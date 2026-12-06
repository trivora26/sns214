import { defineConfig } from '@neon/config/v1';

const env = {
  PRISM_PREVIEW_BRANCH_ID: { value: process.env.PRISM_PREVIEW_BRANCH_ID, required: true },
  PRISM_DATABASE_URL: { value: process.env.PRISM_DATABASE_URL, required: true },
  PRISM_DEMO_SESSION_SECRET: { value: process.env.PRISM_DEMO_SESSION_SECRET, required: true },
  PRISM_DEMO_WORKSPACE: { value: process.env.PRISM_DEMO_WORKSPACE, required: true },
  COURT_ENABLED: { value: process.env.COURT_ENABLED, required: false },
  COURT_HOURLY_LIMIT: { value: process.env.COURT_HOURLY_LIMIT, required: false },
  COURT_DAILY_LIMIT: { value: process.env.COURT_DAILY_LIMIT, required: false },
  COURT_STEP_SECONDS: { value: process.env.COURT_STEP_SECONDS, required: false },
  COURT_GROQ_ENABLED: { value: process.env.COURT_GROQ_ENABLED, required: false },
  GROQ_API_KEY: { value: process.env.GROQ_API_KEY, required: false },
  ADAPTION_ENABLED: { value: process.env.ADAPTION_ENABLED, required: false },
  ADAPTION_SYNTHETIC_ONLY: { value: process.env.ADAPTION_SYNTHETIC_ONLY, required: false },
  ADAPTION_API_KEY: { value: process.env.ADAPTION_API_KEY, required: false },
  ADAPTION_MODEL_ID: { value: process.env.ADAPTION_MODEL_ID, required: false },
  ADAPTION_HOURLY_LIMIT: { value: process.env.ADAPTION_HOURLY_LIMIT, required: false },
};

export default defineConfig({
  branch: (branch) => {
    if (branch.isDefault || branch.name !== 'nexus-prism-preview') {
      throw new Error('PRISM preview configuration requires the isolated nexus-prism-preview branch.');
    }
    return {};
  },
  functions: {
    prismapp: { name: 'ECHO PRISM preview', source: './cloud/prism-preview.ts', env },
    // The replica never receives the optional model provider settings.
    prismreview: { name: 'ECHO PRISM acceptance replica', source: './cloud/prism-preview.ts',
      env: Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('ADAPTION_') && !name.startsWith('COURT_') && !name.startsWith('GROQ_'))) as typeof env },
  },
});
