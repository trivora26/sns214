import { defineConfig } from '@neon/config/v1';

const env = {
  PRISM_PREVIEW_BRANCH_ID: { value: process.env.PRISM_PREVIEW_BRANCH_ID, required: true },
  PRISM_DATABASE_URL: { value: process.env.PRISM_DATABASE_URL, required: true },
  PRISM_DEMO_SESSION_SECRET: { value: process.env.PRISM_DEMO_SESSION_SECRET, required: true },
  PRISM_DEMO_WORKSPACE: { value: process.env.PRISM_DEMO_WORKSPACE, required: true },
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
    prismreview: { name: 'ECHO PRISM acceptance replica', source: './cloud/prism-preview.ts', env },
  },
});
