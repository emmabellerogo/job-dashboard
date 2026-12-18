import { defineConfig } from "@playwright/test";

// Tests run inside the Docker network, so they reach the app by its service
// name ("frontend"), not localhost.
export default defineConfig({
  testDir: "./tests",
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://frontend",
    trace: "off",
  },
});
