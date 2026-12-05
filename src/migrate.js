import pg from 'pg';
import { readFile } from 'node:fs/promises';

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error('Set MIGRATION_DATABASE_URL or DATABASE_URL.');
const requireDemo = process.argv.includes('--require-demo');
const client = new pg.Client({ connectionString: url });

// Each file commits on its own, so a demo problem never undoes the private schema.
async function apply(file) {
  try {
    await client.query('BEGIN');
    await client.query(await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8'));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

await client.connect();
try {
  await apply('001_workspace.sql');
  console.log('Neural Nexus workspace schema applied.');
  const { rowCount } = await client.query("SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'neural_nexus_demo_app'");
  if (rowCount || requireDemo) {
    await apply('002_demo.sql');
    console.log('Neural Nexus demo schema and neural_nexus_demo_app grants applied.');
  } else {
    console.log('Demo schema skipped: role neural_nexus_demo_app does not exist (see db/002_demo.sql).');
  }
  const prism = await client.query("SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'neural_nexus_prism_app'");
  if (prism.rowCount || process.argv.includes('--require-prism')) {
    await apply('003_prism.sql');
    await apply('004_prism_sessions.sql');
    await apply('005_court.sql');
    console.log('ECHO PRISM vault, projection and court schemas applied.');
  }
} finally {
  await client.end();
}
