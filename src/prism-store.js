import pg from 'pg';
import { empty } from './domain.js';
import { reconcileDisclosures } from './prism.js';

const role = 'neural_nexus_prism_app';
export const prismPurpose = 'delivery-planning';

async function checkBoundary(pool) {
  const { rows: [result] } = await pool.query(`
    SELECT current_user = $1
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
      AND NOT has_schema_privilege('public', 'CREATE')
      AND NOT has_schema_privilege('neural_nexus_prism', 'CREATE')
      AND NOT EXISTS (
        SELECT FROM pg_namespace n WHERE n.nspname IN ('neural_nexus','neural_nexus_demo')
          AND has_schema_privilege(n.oid, 'USAGE'))
      AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'neural_nexus_prism' AND c.relname IN ('vaults','projections')
          AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner <> r.oid) = 2 AS safe
    FROM pg_roles r WHERE r.rolname = current_user`, [role]);
  if (!result?.safe) throw new Error('PRISM requires its restricted login and forced vault and projection RLS.');
}

export function createPrismStore(url) {
  if (!url || decodeURIComponent(new URL(url).username) !== role) throw new Error('Set PRISM_DATABASE_URL to the dedicated PRISM login.');
  const pool = new pg.Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 5000, statement_timeout: 5000, idle_in_transaction_session_timeout: 5000, allowExitOnIdle: true });
  pool.on('error', (error) => console.error('PRISM idle connection failed', { code: error.code }));
  let ready;
  const check = () => ready ??= checkBoundary(pool).catch((error) => { ready = undefined; throw error; });

  async function transaction(actor, purpose, fn) {
    await check();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('nexus.prism_org',$1,true), set_config('nexus.prism_department',$2,true), set_config('nexus.prism_purpose',$3,true)",
        [actor.workspace, actor.department, purpose]);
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

  async function released(client, actor, purpose, id) {
    const values = [actor.workspace, actor.department, purpose];
    if (id !== undefined) values.push(id);
    const { rows } = await client.query(`
      SELECT id, owner_department AS "originDepartment", recipient_department AS "recipientDepartment", purpose,
        jsonb_build_object('component', component, 'delayDays', delay_days, 'scheduleImpact', schedule_impact, 'mitigation', mitigation) AS fields,
        approved_at AS "approvedAt", expires_at AS "expiresAt"
      FROM neural_nexus_prism.projections
      WHERE organization = $1 AND recipient_department = $2 AND purpose = $3 AND valid AND expires_at > statement_timestamp()
        ${id === undefined ? '' : 'AND id = $4'}
      ORDER BY approved_at DESC, id`, values);
    return rows;
  }

  // Demo-login sessions, scoped to the organization by row-level security.
  const sessions = (workspace, fn) => transaction({ workspace, department: '' }, '', fn);

  return {
    kind: 'postgres-prism', check, close: () => pool.end(),
    openSession(workspace, id, identity, seconds) {
      return sessions(workspace, async (client) => {
        await client.query('DELETE FROM neural_nexus_prism.sessions WHERE expires_at <= statement_timestamp()');
        await client.query(`INSERT INTO neural_nexus_prism.sessions (id, organization, identity, expires_at)
          VALUES ($1, $2, $3, now() + make_interval(secs => $4))`, [id, workspace, identity, seconds]);
      });
    },
    session(workspace, id) {
      return sessions(workspace, async (client) => (await client.query(
        'SELECT identity FROM neural_nexus_prism.sessions WHERE id = $1 AND organization = $2 AND expires_at > statement_timestamp()',
        [id, workspace])).rows[0]?.identity);
    },
    closeSession(workspace, id) {
      return sessions(workspace, async (client) => {
        if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) {
          await client.query('DELETE FROM neural_nexus_prism.sessions WHERE id = $1 AND organization = $2', [id, workspace]);
        }
      });
    },
    run(actor, fn, { write = false, includeReleased = false } = {}) {
      return transaction(actor, includeReleased ? prismPurpose : '', async (client) => {
        const key = [actor.workspace, actor.department];
        if (write) await client.query('INSERT INTO neural_nexus_prism.vaults VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [...key, empty()]);
        const { rows: [row] } = await client.query(
          `SELECT state FROM neural_nexus_prism.vaults WHERE organization = $1 AND department = $2 ${write ? 'FOR UPDATE' : ''}`, key);
        const state = row?.state ?? empty();
        const incoming = includeReleased ? await released(client, actor, prismPurpose) : undefined;
        const result = await fn(state, incoming);
        if (write) {
          const projections = reconcileDisclosures(state, actor);
          await client.query('UPDATE neural_nexus_prism.vaults SET state = $3 WHERE organization = $1 AND department = $2', [...key, state]);
          await client.query('UPDATE neural_nexus_prism.projections SET valid = false WHERE organization = $1 AND owner_department = $2 AND valid AND NOT (id = ANY($3::uuid[]))',
            [...key, projections.map((item) => item.id)]);
          for (const item of projections) {
            const { component, delayDays, scheduleImpact, mitigation } = item.fields;
            await client.query(`INSERT INTO neural_nexus_prism.projections
              (id,organization,owner_department,recipient_department,purpose,component,delay_days,schedule_impact,mitigation,approved_at,expires_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
            [item.id, ...key, item.recipientDepartment, item.purpose, component, delayDays, scheduleImpact, mitigation, item.approvedAt, item.expiresAt]);
          }
        }
        return result;
      });
    },
    released(actor, purpose, id) {
      return transaction(actor, purpose, (client) => released(client, actor, purpose, id));
    },
  };
}
