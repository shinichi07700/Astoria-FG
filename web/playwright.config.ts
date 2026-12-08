import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: "http://localhost:4173" },
  webServer: [
    {
      command: "npm run dev -- --port 4173",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
      env: {
        VITE_SUPABASE_URL: "http://127.0.0.1:54321",
        VITE_SUPABASE_ANON_KEY: "test-anon-key",
      },
    },
    {
      command: "node tests/e2e/serve-static.mjs .. 4174",
      url: "http://localhost:4174/index.html",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
