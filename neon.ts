import { defineConfig } from "@neon/config/v1";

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
      env: {
        NEXUS_CLOUD_SESSION_SECRET: { value: process.env.NEXUS_CLOUD_SESSION_SECRET, required: true },
      },
    },
    knowledgeci: { name: "Neural Nexus Knowledge CI", source: "./cloud/knowledge-ci.ts" },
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
