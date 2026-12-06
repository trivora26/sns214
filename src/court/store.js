import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { Problem, empty, ingest } from '../domain.js';

const schema = 'neural_nexus_prism';
const cases = `${schema}.court_cases`;
const recordTable = `${schema}.court_records`;
const columns = `id, title, brief, status, organization, department, created_by AS "createdBy",
  created_at AS "createdAt", updated_at AS "updatedAt", parent_case_id AS "parentCaseId",
  lease_id AS "leaseId", lease_until AS "leaseUntil"`;
const recordColumns = `id, kind, actor, round, payload, simulated, created_at AS "createdAt", idempotency_key AS key`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Longer than the worst-case step, so a slow provider cannot start a duplicate run.
const leaseSeconds = 600;

export function createCourtStore(url) {
  const pool = new pg.Pool({ connectionString: url, max: 4, allowExitOnIdle: true,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, idle_in_transaction_session_timeout: 5000 });
  pool.on('error', (error) => console.error('Court idle connection failed', { code: error.code }));
  let checked;
  const check = () => checked ??= pool.query(`
    SELECT current_user = 'neural_nexus_prism_app'
      AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
      AND NOT has_schema_privilege('${schema}', 'CREATE')
      AND NOT has_table_privilege('${recordTable}', 'UPDATE,DELETE,TRUNCATE')
      AND NOT has_any_column_privilege('${recordTable}', 'UPDATE')
      AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = '${schema}' AND c.relname IN ('court_cases', 'court_records')
          AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner <> r.oid) = 2 AS safe
    FROM pg_roles r WHERE r.rolname = current_user`).then(({ rows: [row] }) => {
    if (!row?.safe) throw new Error('Court requires restricted app grants and forced RLS.');
  }).catch((error) => { checked = undefined; throw error; });

  async function run(actor, fn) {
    await check();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('nexus.prism_org',$1,true), set_config('nexus.prism_department',$2,true)",
        [actor.workspace, actor.department]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  return { run, close: () => pool.end() };
}

export async function getCase(client, id, lock = false) {
  if (!uuid.test(id)) throw new Problem(404, 'Court case does not exist.');
  const { rows: [row] } = await client.query(`SELECT ${columns} FROM ${cases} WHERE id = $1 ${lock === true ? 'FOR UPDATE' : lock === 'share' ? 'FOR SHARE' : ''}`, [id]);
  if (!row) throw new Problem(404, 'Court case does not exist.');
  return row;
}

export async function records(client, id) {
  return (await client.query(`SELECT ${recordColumns} FROM ${recordTable}
    WHERE case_id = $1 ORDER BY created_at, id`, [id])).rows;
}

export async function append(client, row, kind, actor, payload, { round = 0, simulated = false, key = `${kind}:${actor}:${round}` } = {}) {
  const { rows: [record] } = await client.query(`INSERT INTO ${recordTable}
    (id, case_id, organization, department, kind, actor, round, payload, simulated, idempotency_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (case_id, idempotency_key) DO NOTHING
    RETURNING ${recordColumns}`, [randomUUID(), row.id, row.organization, row.department, kind, actor, round, payload, simulated, key]);
  return record;
}

export async function createCase(client, actor, title, brief, parentId = null) {
  const { rows: [row] } = await client.query(`INSERT INTO ${cases}
    (id, organization, department, title, brief, status, created_by, parent_case_id)
    VALUES ($1,$2,$3,$4,$5,'registered',$6,$7) RETURNING ${columns}`,
  [randomUUID(), actor.workspace, actor.department, title, brief, actor.id, parentId]);
  return row;
}

export async function listCases(client, query) {
  return (await client.query(`SELECT c.id, c.title, c.status, c.parent_case_id AS "parentCaseId", v.payload->>'decision' AS decision, v.payload->>'gate' AS gate,
    (v.payload->>'score')::numeric::float8 AS score, c.created_at AS "createdAt", c.updated_at AS "updatedAt",
    COALESCE(v.simulated, false) AS simulated,
    EXISTS (SELECT FROM ${recordTable} m WHERE m.case_id = c.id AND m.kind = 'audit' AND m.payload->>'action' = 'missing'
      AND NOT EXISTS (SELECT FROM ${recordTable} r WHERE r.case_id = c.id AND r.kind = m.payload->>'task'
        AND r.actor = m.payload->>'actor' AND r.round = COALESCE((m.payload->>'round')::int, 0))) AS degraded,
    (SELECT count(*)::integer FROM ${recordTable} x WHERE x.case_id = c.id AND x.kind IN ('submission','assessment','audit','verdict')
      AND (jsonb_path_exists(x.payload, '$.risks[*] ? (@.severity == "critical")')
        OR (x.kind = 'audit' AND x.payload->>'action' = 'inherited_risk' AND x.payload->>'severity' = 'critical'
          AND NOT EXISTS (SELECT FROM ${recordTable} rr WHERE rr.case_id = c.id AND rr.kind = 'audit'
            AND rr.payload->>'action' = 'risk_resolution' AND rr.payload->>'riskId' = x.payload->>'riskId')))) AS "criticalRisks",
    (SELECT count(*)::integer FROM ${recordTable} cond WHERE cond.case_id = c.id AND cond.kind = 'condition'
      AND NOT EXISTS (SELECT FROM ${recordTable} e WHERE e.case_id = c.id AND e.kind = 'test_evidence'
        AND e.payload->>'conditionId' = cond.payload->>'id' AND e.payload->>'kindKey' = cond.payload->>'kindKey'
        AND e.payload->>'submittedRole' = 'reviewer' AND e.payload->>'submittedBy' <> c.created_by)) AS "pendingConditions"
    FROM ${cases} c LEFT JOIN ${recordTable} v ON v.case_id = c.id AND v.kind = 'verdict'
    WHERE $1 = '' OR strpos(lower(c.title), lower($1)) > 0 OR strpos(c.status, lower($1)) > 0
      OR strpos(lower(v.payload->>'decision'), lower($1)) > 0
    ORDER BY c.updated_at DESC, c.id`, [query])).rows;
}

// Proposals in this department that have not been approved. The lock makes two
// simultaneous registrations take turns.
export async function unapproved(client, actor) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['court', actor.workspace, actor.department])]);
  return (await client.query(`SELECT c.id, c.title, c.brief FROM ${cases} c
    LEFT JOIN ${recordTable} v ON v.case_id = c.id AND v.kind = 'verdict'
    WHERE COALESCE(v.payload->>'decision', '') NOT IN ('APPROVED', 'APPROVED_WITH_CONDITIONS')
    ORDER BY c.created_at DESC`)).rows;
}

// The case and its ancestors, nearest first. RLS keeps the walk inside one department.
export async function lineage(client, row) {
  const chain = [row];
  while (chain.at(-1).parentCaseId && chain.length <= 20) chain.push(await getCase(client, chain.at(-1).parentCaseId));
  return chain;
}

export async function children(client, id) {
  return (await client.query(`SELECT id, title, status FROM ${cases} WHERE parent_case_id = $1 ORDER BY created_at, id`, [id])).rows;
}

// Model calls this department has started in the last day, across every server.
// Parallel cases of one organization take turns, so the daily allowance cannot be spent twice.
export async function dailyCalls(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('court-daily:' || coalesce(current_setting('nexus.prism_org', true), ''), 0))");
  const { rows: [row] } = await client.query(`SELECT count(*)::integer AS calls FROM ${recordTable}
    WHERE kind = 'invocation' AND payload->>'phase' = 'start' AND NOT simulated AND created_at > clock_timestamp() - interval '24 hours'`);
  return row.calls;
}

export async function claim(client, row, lease) {
  await client.query(`UPDATE ${cases} SET lease_id = $2, lease_until = clock_timestamp() + make_interval(secs => $3)
    WHERE id = $1`, [row.id, lease, leaseSeconds]);
}

export async function setStatus(client, row, status) {
  await client.query(`UPDATE ${cases} SET status = $2, updated_at = clock_timestamp(), lease_id = NULL, lease_until = NULL
    WHERE id = $1`, [row.id, status]);
}

export async function touch(client, row) {
  await client.query(`UPDATE ${cases} SET updated_at = clock_timestamp() WHERE id = $1`, [row.id]);
}

export async function vaultState(client, actor, write = false) {
  const key = [actor.workspace, actor.department];
  if (write) {
    await client.query(`INSERT INTO ${schema}.vaults (organization, department, state)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [...key, empty()]);
  }
  const { rows: [row] } = await client.query(`SELECT state FROM ${schema}.vaults
    WHERE organization = $1 AND department = $2 ${write ? 'FOR UPDATE' : ''}`, key);
  return row?.state ?? empty();
}

// Written once, labelled as model-generated, and never editable afterwards.
export async function ingestRecord(client, actor, court, record) {
  const state = await vaultState(client, actor, true);
  const result = ingest(state, actor, {
    title: record.title, kind: 'decision', project: 'NEXUS COURT', origin: record.origin, text: record.text,
    dependencies: court.brief.sourceIds.filter((id) => state.sources.some((source) => source.id === id && source.current)).slice(0, 12),
  });
  Object.assign(result.source, { generated: 'court', court: record.court });
  result.source.versions.at(-1).generated = 'court';
  // Ingest only appends a new source. Existing disclosures retain their pinned versions.
  await client.query(`UPDATE ${schema}.vaults SET state = $3 WHERE organization = $1 AND department = $2`,
    [actor.workspace, actor.department, state]);
  return result.source.id;
}
