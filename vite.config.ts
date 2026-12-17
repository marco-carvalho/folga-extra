import { defineConfig } from "vitest/config";
import type { BrowserInstanceOption } from "vitest/node";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";

function chromiumIn(timeZone: string): BrowserInstanceOption {
  return {
    browser: "chromium",
    name: `chromium ${timeZone}`,
    provider: playwright({
      contextOptions: { locale: "en-US", timezoneId: timeZone },
    }),
    provide: { timeZone },
  };
}

const holidayTests = ["src/holidays.test.ts"];

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/vacation-calculator/",
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [
        chromiumIn("America/Sao_Paulo"),
        { ...chromiumIn("Pacific/Honolulu"), include: holidayTests },
        { ...chromiumIn("Asia/Tokyo"), include: holidayTests },
      ],
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/main.tsx", "src/**/*.d.ts"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
