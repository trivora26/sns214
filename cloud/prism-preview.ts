import { createApiAdapter } from './adapter.ts';
import { dashboard } from './dashboard.ts';
import { createApp } from '../src/server.js';

export default dashboard(createApiAdapter(() => {
  if (!process.env.PRISM_PREVIEW_BRANCH_ID || process.env.NEON_BRANCH_ID !== process.env.PRISM_PREVIEW_BRANCH_ID) {
    throw new Error('PRISM is restricted to its dedicated preview branch.');
  }
  return createApp({
    NODE_ENV: 'production',
    DEMO_MODE: 'false',
    PRISM_MODE: 'true',
    PRISM_DATABASE_URL: process.env.PRISM_DATABASE_URL,
    NEXUS_ACCOUNTS: process.env.NEXUS_ACCOUNTS,
  });
}));
