import { defineConfig } from "@neon/config/v1";
import deployment from "./neon";

export default defineConfig({ functions: deployment.functions });
