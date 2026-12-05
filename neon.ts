import { defineConfig } from "@neon/config/v1";

// Both Functions serve the same demo API, so they share these secrets.
// DEMO_DATABASE_URL must be the neural_nexus_demo_app login, never an owner DSN.
const demoEnv = {
  NEXUS_CLOUD_SESSION_SECRET: { value: process.env.NEXUS_CLOUD_SESSION_SECRET, required: true },
  DEMO_DATABASE_URL: { value: process.env.DEMO_DATABASE_URL, required: true },
  DEMO_SESSION_TTL_SECONDS: { value: process.env.DEMO_SESSION_TTL_SECONDS, required: false },
};

export default defineConfig({
  // Declare your Neon services here
  preview: {
    realtime: true,
  },
  auth: true,
  aiGateway: true,
  functions: {
    nexusapp: {
      name: "Neural Nexus Dashboard",
      source: "./cloud/dashboard.ts",
      env: demoEnv,
    },
    knowledgeci: { name: "Neural Nexus Knowledge CI", source: "./cloud/knowledge-ci.ts", env: demoEnv },
  },
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
