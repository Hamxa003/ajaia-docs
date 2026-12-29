import type { NextConfig } from "next";

const config: NextConfig = {
  // Stop the CLI from writing an AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // These load WASM or files at runtime, so they must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "happy-dom", "mammoth"],
};

export default config;
