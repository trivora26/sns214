import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/server.js';
import { createPrismStore } from '../src/prism-store.js';
import { verifySignatureScenario } from '../scripts/verify-signature-scenario.mjs';

const database = process.env.TEST_PRISM_DATABASE_URL;

test('the procurement-to-production signature scenario holds over HTTP', { skip: !database }, async (t) => {
  const env = {
    DEMO_MODE: 'false',
    PRISM_MODE: 'true',
    PRISM_DEMO_LOGIN: 'true',
    PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'),
    // A fresh synthetic workspace per run keeps repeated runs independent.
    PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
    PRISM_DATABASE_URL: database,
  };
  const store = createPrismStore(database);
  const server = createApp(env, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  });

  const result = await verifySignatureScenario(`http://127.0.0.1:${server.address().port}`);
  assert.match(result.disclosureId, /^[0-9a-f-]{36}$/);
  assert.match(result.packageId, /^[0-9a-f-]{36}$/);
});
