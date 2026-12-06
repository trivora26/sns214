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
    // One-click synthetic identities. The branch check above confines this to the
    // isolated preview; no bearer accounts are configured here.
    PRISM_DEMO_LOGIN: 'true',
    PRISM_DEMO_SESSION_SECRET: process.env.PRISM_DEMO_SESSION_SECRET,
    PRISM_DEMO_WORKSPACE: process.env.PRISM_DEMO_WORKSPACE,
    // Optional explanation provider. Disabled by default; deploy works without
    // it and the interface hides the controls while it is absent.
    COURT_ENABLED: process.env.COURT_ENABLED,
    COURT_HOURLY_LIMIT: process.env.COURT_HOURLY_LIMIT,
    COURT_DAILY_LIMIT: process.env.COURT_DAILY_LIMIT,
    COURT_STEP_SECONDS: process.env.COURT_STEP_SECONDS,
    COURT_GROQ_ENABLED: process.env.COURT_GROQ_ENABLED,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    ADAPTION_ENABLED: process.env.ADAPTION_ENABLED,
    ADAPTION_SYNTHETIC_ONLY: process.env.ADAPTION_SYNTHETIC_ONLY,
    ADAPTION_API_KEY: process.env.ADAPTION_API_KEY,
    ADAPTION_MODEL_ID: process.env.ADAPTION_MODEL_ID,
    ADAPTION_HOURLY_LIMIT: process.env.ADAPTION_HOURLY_LIMIT,
  });
}));
