import pg from 'pg';
import { readFile } from 'node:fs/promises';

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error('Set MIGRATION_DATABASE_URL or DATABASE_URL.');
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(await readFile(new URL('../db/001_workspace.sql', import.meta.url), 'utf8'));
  await client.query('COMMIT');
  console.log('Neural Nexus workspace schema applied.');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await client.end();
}
