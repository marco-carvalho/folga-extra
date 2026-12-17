import Holidays from "date-holidays";
import type { HolidaysTypes } from "date-holidays";
import { z } from "zod";
import { formDataSchema, plainDateSchema } from "./urlState";

const hd = new Holidays();

export const holidaySchema = z.object({
  date: plainDateSchema,
  name: z.string(),
});
export type Holiday = z.infer<typeof holidaySchema>;

export const selectOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
});
export type SelectOption = z.infer<typeof selectOptionSchema>;

const holidayQuerySchema = formDataSchema.pick({
  workCountry: true,
  workState: true,
  windowStart: true,
  windowEnd: true,
  holidayTypes: true,
});
export type HolidayQuery = z.infer<typeof holidayQuerySchema>;

function toSortedOptions(entries: [string, string][]): SelectOption[] {
  return entries
    .map(([code, name]) => ({
      value: code,
      label: name,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function getCountryOptions(): SelectOption[] {
  return toSortedOptions(Object.entries(hd.getCountries()));
}

export function getStateOptions(country: string): SelectOption[] {
  if (!country) {
    return [];
  }

  return [
    { value: "", label: "-" },
    ...toSortedOptions(Object.entries(hd.getStates(country) || {})),
  ];
}

function expandHoliday(
  holiday: HolidaysTypes.Holiday,
  timeZone: string,
): Holiday[] {
  const start = Temporal.PlainDateTime.from(
    holiday.date.slice(0, 19),
  ).toZonedDateTime(timeZone);
  const end = start
    .add({ milliseconds: holiday.end.getTime() - holiday.start.getTime() })
    .toPlainDate();
  const days: Holiday[] = [];
  let currentDate = start.toPlainDate();
  while (Temporal.PlainDate.compare(currentDate, end) < 0) {
    days.push({ date: currentDate, name: holiday.name });
    currentDate = currentDate.add({ days: 1 });
  }
  return days;
}

export function getHolidays(query: HolidayQuery): Holiday[] {
  const { windowStart, windowEnd } = query;
  if (!windowStart || !windowEnd) {
    return [];
  }

  hd.init(query.workCountry, query.workState);
  const [timeZone] = hd.getTimezones();

  const holidayList: Holiday[] = [];
  for (let year = windowStart.year; year <= windowEnd.year; year++) {
    holidayList.push(
      ...hd
        .getHolidays(year)
        .filter((h) => query.holidayTypes.has(h.type))
        .flatMap((h) => expandHoliday(h, timeZone)),
    );
  }
  return holidayList;
}
