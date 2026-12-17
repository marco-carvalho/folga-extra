import { afterEach, vi } from "vitest";

declare module "vitest" {
  interface ProvidedContext {
    timeZone: string;
  }
}

const initialUrl = window.location.href;

export function visit(search: string): void {
  window.history.replaceState(null, "", `${window.location.pathname}${search}`);
}

export function pinToday(isoDate: string): void {
  vi.setSystemTime(new Date(`${isoDate}T12:00:00-03:00`));
}

export function date(isoDate: string): Temporal.PlainDate {
  return Temporal.PlainDate.from(isoDate);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", initialUrl);
  localStorage.clear();
  document.documentElement.classList.remove("dark");
});
