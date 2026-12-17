import { z } from "zod";
import { formDataSchema, plainDateSchema, type FormData } from "./urlState";
import type { Holiday } from "./holidays";

const vacationPeriodSchema = z.object({
  offStart: plainDateSchema,
  offEnd: plainDateSchema,
  vacationStart: plainDateSchema,
  vacationEnd: plainDateSchema,
  vacationDays: z.number(),
});
export type VacationPeriod = z.infer<typeof vacationPeriodSchema>;

const offRangeSchema = vacationPeriodSchema.pick({
  offStart: true,
  offEnd: true,
});
export type OffRange = z.infer<typeof offRangeSchema>;

const dateWindowSchema = formDataSchema.pick({
  windowStart: true,
  windowEnd: true,
});
export type DateWindow = z.infer<typeof dateWindowSchema>;

const calculationInputSchema = z.object({
  windowStart: plainDateSchema,
  windowEnd: plainDateSchema,
  dayCounts: z.array(z.number()),
});
export type CalculationInput = z.infer<typeof calculationInputSchema>;

const periodGroupSchema = z.object({
  extraDays: z.number(),
  periods: z.array(vacationPeriodSchema),
});
export type PeriodGroup = z.infer<typeof periodGroupSchema>;

export function isWithinRange(
  date: Temporal.PlainDate,
  start: Temporal.PlainDate,
  end: Temporal.PlainDate,
): boolean {
  return (
    Temporal.PlainDate.compare(date, start) >= 0 &&
    Temporal.PlainDate.compare(date, end) <= 0
  );
}

export function isWeekend(date: Temporal.PlainDate): boolean {
  const day = date.dayOfWeek;
  return day === 6 || day === 7;
}

export function findHoliday(
  date: Temporal.PlainDate,
  holidays: Holiday[],
): Holiday | undefined {
  return holidays.find((holiday) => holiday.date.equals(date));
}

function isDayOff(date: Temporal.PlainDate, holidays: Holiday[]): boolean {
  return isWeekend(date) || findHoliday(date, holidays) !== undefined;
}

export function formatDate(date: Temporal.PlainDate): string {
  const day = date.day.toString().padStart(2, "0");
  const month = date.month.toString().padStart(2, "0");
  return `${day}/${month}/${date.year}`;
}

export function getTotalDaysOff(range: OffRange): number {
  return range.offStart.until(range.offEnd, { largestUnit: "day" }).days + 1;
}

export function getExtraDays(period: VacationPeriod): number {
  return getTotalDaysOff(period) - period.vacationDays;
}

export function getWindowStartError(window: DateWindow): string | null {
  if (!window.windowStart) {
    return "Please enter a valid window start";
  }
  return null;
}

export function getWindowEndError(window: DateWindow): string | null {
  if (!window.windowEnd) {
    return "Please enter a valid window end";
  }
  if (
    window.windowStart &&
    Temporal.PlainDate.compare(window.windowEnd, window.windowStart) <= 0
  ) {
    return "Window end must be after window start";
  }
  return null;
}

function hasDayCountErrors(form: FormData): boolean {
  return (
    form.vacationDaysMode === "range" &&
    (form.minVacationDays <= 0 ||
      form.maxVacationDays <= 0 ||
      form.minVacationDays > form.maxVacationDays)
  );
}

function getDayCounts(form: FormData): number[] {
  if (form.vacationDaysMode === "list") {
    return form.vacationDaysList;
  }
  return Array.from(
    { length: form.maxVacationDays - form.minVacationDays + 1 },
    (_, i) => form.minVacationDays + i,
  );
}

export function getCalculationInput(form: FormData): CalculationInput | null {
  const { windowStart, windowEnd } = form;
  if (
    !windowStart ||
    !windowEnd ||
    Temporal.PlainDate.compare(windowEnd, windowStart) <= 0 ||
    hasDayCountErrors(form)
  ) {
    return null;
  }
  return { windowStart, windowEnd, dayCounts: getDayCounts(form) };
}

function extendWhileDayOff(
  date: Temporal.PlainDate,
  step: number,
  holidays: Holiday[],
): Temporal.PlainDate {
  let edge = date;
  while (isDayOff(edge.add({ days: step }), holidays)) {
    edge = edge.add({ days: step });
  }
  return edge;
}

function findPeriodsForDayCount(
  input: CalculationInput,
  vacationDays: number,
  holidays: Holiday[],
): VacationPeriod[] {
  const periods: VacationPeriod[] = [];
  for (
    let vacationStart = input.windowStart;
    Temporal.PlainDate.compare(vacationStart, input.windowEnd) <= 0;
    vacationStart = vacationStart.add({ days: 1 })
  ) {
    if (isDayOff(vacationStart, holidays)) {
      continue;
    }
    const vacationEnd = vacationStart.add({ days: vacationDays - 1 });
    if (Temporal.PlainDate.compare(vacationEnd, input.windowEnd) > 0) {
      break;
    }
    periods.push({
      offStart: extendWhileDayOff(vacationStart, -1, holidays),
      offEnd: extendWhileDayOff(vacationEnd, 1, holidays),
      vacationStart,
      vacationEnd,
      vacationDays,
    });
  }

  if (periods.length === 0) {
    throw new Error(
      "Could not find any valid vacation period within the search range",
    );
  }
  return periods;
}

function tryFindPeriodsForDayCount(
  input: CalculationInput,
  vacationDays: number,
  holidays: Holiday[],
): VacationPeriod[] {
  try {
    return findPeriodsForDayCount(input, vacationDays, holidays);
  } catch {
    console.warn(`No valid periods found for ${vacationDays} vacation days`);
    return [];
  }
}

export function findVacationPeriods(
  input: CalculationInput,
  holidays: Holiday[],
): VacationPeriod[] {
  return input.dayCounts
    .flatMap((vacationDays) =>
      tryFindPeriodsForDayCount(input, vacationDays, holidays),
    )
    .filter((period) => getExtraDays(period) > 0)
    .sort(
      (a, b) =>
        getExtraDays(b) - getExtraDays(a) ||
        Temporal.PlainDate.compare(a.vacationStart, b.vacationStart),
    );
}

export function groupPeriodsByExtraDays(
  periods: VacationPeriod[],
): PeriodGroup[] {
  const periodsByExtraDays = new Map<number, VacationPeriod[]>();
  for (const period of periods) {
    const extraDays = getExtraDays(period);
    periodsByExtraDays.set(extraDays, [
      ...(periodsByExtraDays.get(extraDays) ?? []),
      period,
    ]);
  }
  return Array.from(periodsByExtraDays, ([extraDays, group]) => ({
    extraDays,
    periods: group,
  })).sort((a, b) => b.extraDays - a.extraDays);
}

export function getHolidaysInWindow(
  holidays: Holiday[],
  window: DateWindow,
): Holiday[] {
  const { windowStart, windowEnd } = window;
  if (!windowStart || !windowEnd) {
    return [];
  }
  return holidays
    .filter((h) => isWithinRange(h.date, windowStart, windowEnd))
    .sort((a, b) => Temporal.PlainDate.compare(a.date, b.date));
}
