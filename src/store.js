import pg from 'pg';
import { empty } from './domain.js';

export function createStore(url) {
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 });
    pool.on('error', () => console.error('Idle database connection failed.'));
    return {
      kind: 'postgres',
      async check() { await pool.query('SELECT 1 FROM neural_nexus.workspaces LIMIT 0'); },
      close: () => pool.end(),
      async run(id, work, { write = false, seed = empty } = {}) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SELECT set_config('nexus.workspace', $1, true)", [id]);
          if (write) {
            await client.query('INSERT INTO neural_nexus.workspaces(id, state) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, seed()]);
          }
          const { rows } = await client.query(
            write ? 'SELECT state FROM neural_nexus.workspaces WHERE id = $1 FOR UPDATE' : 'SELECT state FROM neural_nexus.workspaces WHERE id = $1', [id],
          );
          const state = rows[0]?.state ?? seed();
          const value = work(state);
          if (write) await client.query('UPDATE neural_nexus.workspaces SET state = $2, updated_at = now() WHERE id = $1', [id, state]);
          await client.query('COMMIT');
          return value;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }

  const workspaces = new Map();
  return {
    kind: 'memory',
    async check() {},
    async close() {},
    async run(id, work, { write = false, seed = empty } = {}) {
      const state = structuredClone(workspaces.get(id) ?? seed());
      const value = work(state);
      if (write) {
        workspaces.delete(id);
        workspaces.set(id, state);
        if (workspaces.size > 40) workspaces.delete(workspaces.keys().next().value);
      }
      return value;
    },
  };
}
