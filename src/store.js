import pg from 'pg';
import { empty, Problem } from './domain.js';

export const demoRole = 'neural_nexus_demo_app';

export function defaultStore(env) {
  const isDemo = env.DEMO_MODE !== 'false';
  if (env.CLOUD_DEMO === 'true' && !env.DEMO_DATABASE_URL) throw new Error('Hosted demos require DEMO_DATABASE_URL.');
  return isDemo && env.DEMO_DATABASE_URL ? createDemoStore(env.DEMO_DATABASE_URL) : createStore(env.DATABASE_URL);
}

// Row-locked JSON workspaces. A missing seeded workspace is created and committed
// in its own transaction, then read back, so every instance sees the same IDs
// even when the request that created it later fails.
function postgresStore({ pool, table, settings, create, ready = async () => {}, alwaysPersist = false }) {
  pool.on('error', () => console.error('Idle database connection failed.'));

  async function transaction(id, work) {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      const entries = Object.entries(settings(id));
      await client.query(
        `SELECT ${entries.map((_, index) => `set_config($${index * 2 + 1}, $${index * 2 + 2}, true)`).join(', ')}`, entries.flat(),
      );
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => { broken = true; });
      if (error.code === '23514') throw new Problem(409, 'This workspace reached its storage limit.');
      throw error;
    } finally {
      client.release(broken);
    }
  }

  return {
    kind: 'postgres',
    close: () => pool.end(),
    async run(id, work, { write = false, seed = empty, persist = false, expiresAt } = {}) {
      await ready();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const result = await transaction(id, async (client) => {
          const select = () => client.query(`SELECT state FROM ${table} WHERE id = $1${write ? ' FOR UPDATE' : ''}`, [id]);
          let { rows } = await select();
          if (!rows.length) {
            if (persist || alwaysPersist) return null;
            if (write) {
              await create(client, id, seed(), expiresAt);
              ({ rows } = await select());
            }
          }
          const state = rows[0]?.state ?? seed();
          const value = work(state);
          if (write) {
            const { rowCount } = await client.query(`UPDATE ${table} SET state = $2, updated_at = now() WHERE id = $1`, [id, state]);
            if (rowCount !== 1) throw new Problem(409, 'This workspace is no longer available. Reload and try again.');
          }
          return { value };
        });
        if (result) return result.value;
        await transaction(id, (client) => create(client, id, seed(), expiresAt));
      }
      throw new Problem(503, 'The workspace could not be opened.');
    },
  };
}

export function createStore(url) {
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 });
    const store = postgresStore({
      pool,
      table: 'neural_nexus.workspaces',
      settings: (id) => ({ 'nexus.workspace': id }),
      create: (client, id, state) => client.query('INSERT INTO neural_nexus.workspaces(id, state) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, state]),
    });
    return { ...store, async check() { await pool.query('SELECT 1 FROM neural_nexus.workspaces LIMIT 0'); } };
  }

  const workspaces = new Map();
  return {
    kind: 'memory',
    async check() {},
    async close() {},
    async run(id, work, { write = false, seed = empty, persist = false } = {}) {
      const keep = (state) => {
        workspaces.delete(id);
        workspaces.set(id, state);
        if (workspaces.size > 40) workspaces.delete(workspaces.keys().next().value);
      };
      if (persist && !workspaces.has(id)) keep(seed());
      const state = structuredClone(workspaces.get(id) ?? seed());
      const value = work(state);
      if (write) keep(state);
      return value;
    },
  };
}

// Everything the demo login must be, and must not be able to reach.
const boundary = `
SELECT current_user = $1 AND session_user = $1
  AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
  AND NOT pg_catalog.has_database_privilege(current_database(), 'CREATE')
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspowner = r.oid
    OR (n.nspname = 'neural_nexus' AND pg_catalog.has_schema_privilege(n.oid, 'USAGE, CREATE'))
    OR (n.nspname = 'neural_nexus_demo' AND pg_catalog.has_schema_privilege(n.oid, 'CREATE')))
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'neural_nexus' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND (pg_catalog.has_table_privilege(c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        OR pg_catalog.has_any_column_privilege(c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')))
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname <> 'neural_nexus_demo' AND n.nspname !~ '^pg_'
      AND (c.relowner = r.oid OR EXISTS (SELECT 1 FROM pg_catalog.aclexplode(c.relacl) a WHERE a.grantee = r.oid)))
  AND EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid = 'neural_nexus_demo.workspaces'::regclass
    AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner <> r.oid
    AND pg_catalog.has_table_privilege(c.oid, 'SELECT')
    AND pg_catalog.has_column_privilege(c.oid, 'state', 'UPDATE')
    AND NOT pg_catalog.has_table_privilege(c.oid, 'INSERT, DELETE, TRUNCATE')
    AND NOT pg_catalog.has_column_privilege(c.oid, 'expires_at', 'UPDATE'))
  AND pg_catalog.has_function_privilege('neural_nexus_demo.create_workspace(jsonb, timestamptz)', 'EXECUTE')
  AS ok
FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`;

export function createDemoStore(url) {
  // Never let a missing user or host fall back to inherited PG* owner settings.
  let target;
  try {
    target = new URL(url);
  } catch {
    throw new Error('DEMO_DATABASE_URL is not a valid PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !target.hostname || target.username !== demoRole
    || target.searchParams.has('user')) {
    throw new Error(`DEMO_DATABASE_URL must be a PostgreSQL URL for the ${demoRole} role with an explicit host.`);
  }
  const pool = new pg.Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10_000, query_timeout: 8000 });

  async function verify() {
    const { rows } = await pool.query(boundary, [demoRole]);
    if (rows[0]?.ok !== true) throw new Error('The demo database role or table does not meet the isolation requirements.');
  }
  let verified;
  const ready = () => verified ??= verify().catch((error) => {
    verified = undefined;
    throw error;
  });

  const store = postgresStore({
    pool,
    ready,
    alwaysPersist: true,
    table: 'neural_nexus_demo.workspaces',
    settings: (id) => ({
      'nexus.demo_workspace': id, statement_timeout: '5000', lock_timeout: '3000', idle_in_transaction_session_timeout: '5000',
    }),
    async create(client, _id, state, expiresAt) {
      const { rows } = await client.query('SELECT neural_nexus_demo.create_workspace($1::jsonb, to_timestamp($2)) AS outcome', [JSON.stringify(state), expiresAt]);
      if (rows[0].outcome === 'full') throw new Problem(429, 'The demo is at capacity. Please try again later.');
      if (rows[0].outcome !== 'ready') throw Object.assign(new Problem(409, 'This demo session expired. Reload to start a new one.'), { sessionExpired: true });
    },
  });
  return {
    ...store,
    async check() {
      await verify();
      await pool.query('SELECT 1 FROM neural_nexus_demo.workspaces LIMIT 0');
    },
  };
}
