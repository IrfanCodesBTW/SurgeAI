import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["line"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command:
        "cd .. && uv run --project backend --locked --no-sync uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000",
      url: "http://127.0.0.1:8000/readyz",
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: "npm run dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
