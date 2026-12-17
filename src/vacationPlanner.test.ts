import { describe, expect, test, vi } from "vitest";
import type { FormData } from "./urlState";
import type { Holiday } from "./holidays";
import {
  findHoliday,
  findVacationPeriods,
  formatDate,
  formatDayCount,
  getCalculationInput,
  getDayKind,
  getExtraDays,
  getHolidaysInWindow,
  getTotalDaysOff,
  getWindowEndError,
  getWindowStartError,
  groupPeriodsByExtraDays,
  isWeekend,
  isWithinRange,
  type CalculationInput,
  type VacationPeriod,
} from "./vacationPlanner";
import { date } from "./test/environment";

const goodFriday: Holiday = {
  date: date("2026-04-03"),
  name: "Sexta-Feira Santa",
};
const tiradentes: Holiday = {
  date: date("2026-04-21"),
  name: "Dia de Tiradentes",
};
const labourDay: Holiday = {
  date: date("2026-05-01"),
  name: "Dia do trabalhador",
};
const holidays = [goodFriday, tiradentes, labourDay];

const baseForm: FormData = {
  workCountry: "BR",
  workState: "",
  vacationDaysMode: "range",
  vacationDayType: "calendar",
  minVacationDays: 3,
  maxVacationDays: 5,
  vacationDaysList: [2, 7],
  windowStart: date("2026-04-01"),
  windowEnd: date("2026-04-30"),
  holidayTypes: new Set(["public"]),
};

function period(
  vacationStart: string,
  vacationEnd: string,
  offStart: string,
  offEnd: string,
): VacationPeriod {
  return {
    offStart: date(offStart),
    offEnd: date(offEnd),
    vacationStart: date(vacationStart),
    vacationEnd: date(vacationEnd),
    vacationDays:
      date(vacationStart).until(date(vacationEnd), { largestUnit: "day" })
        .days + 1,
    dayType: "calendar",
  };
}

function businessPeriod(
  vacationStart: string,
  vacationEnd: string,
  offStart: string,
  offEnd: string,
  vacationDays: number,
): VacationPeriod {
  return {
    ...period(vacationStart, vacationEnd, offStart, offEnd),
    vacationDays,
    dayType: "business",
  };
}

function businessInput(
  windowStart: string,
  windowEnd: string,
  dayCounts: number[],
): CalculationInput {
  return {
    windowStart: date(windowStart),
    windowEnd: date(windowEnd),
    dayCounts,
    dayType: "business",
  };
}

describe("date helpers", () => {
  test("isWithinRange includes both ends", () => {
    const start = date("2026-04-01");
    const end = date("2026-04-03");

    expect(isWithinRange(start, start, end)).toBe(true);
    expect(isWithinRange(end, start, end)).toBe(true);
    expect(isWithinRange(date("2026-03-31"), start, end)).toBe(false);
    expect(isWithinRange(date("2026-04-04"), start, end)).toBe(false);
  });

  test("isWeekend is true only on Saturday and Sunday", () => {
    expect(isWeekend(date("2026-04-03"))).toBe(false);
    expect(isWeekend(date("2026-04-04"))).toBe(true);
    expect(isWeekend(date("2026-04-05"))).toBe(true);
  });

  test("findHoliday returns the holiday on that date", () => {
    expect(findHoliday(date("2026-04-21"), holidays)).toBe(tiradentes);
    expect(findHoliday(date("2026-04-22"), holidays)).toBeUndefined();
  });

  test("formatDate writes day/month/year with padding", () => {
    expect(formatDate(date("2026-04-03"))).toBe("03/04/2026");
    expect(formatDate(date("2026-11-15"))).toBe("15/11/2026");
  });

  test("counts total and extra days off of a period", () => {
    const easter = period(
      "2026-04-02",
      "2026-04-02",
      "2026-04-02",
      "2026-04-05",
    );

    expect(getTotalDaysOff(easter)).toBe(4);
    expect(getExtraDays(easter)).toBe(3);
  });
});

describe("window errors", () => {
  test("asks for a window start", () => {
    expect(getWindowStartError({ ...baseForm, windowStart: null })).toBe(
      "Please enter a valid window start",
    );
    expect(getWindowStartError(baseForm)).toBeNull();
  });

  test("asks for a window end after the start", () => {
    expect(getWindowEndError({ ...baseForm, windowEnd: null })).toBe(
      "Please enter a valid window end",
    );
    expect(
      getWindowEndError({ ...baseForm, windowEnd: date("2026-04-01") }),
    ).toBe("Window end must be after window start");
    expect(getWindowEndError({ ...baseForm, windowStart: null })).toBeNull();
    expect(getWindowEndError(baseForm)).toBeNull();
  });
});

describe("getCalculationInput", () => {
  test("tries every day count of the range", () => {
    expect(getCalculationInput(baseForm)).toEqual({
      windowStart: date("2026-04-01"),
      windowEnd: date("2026-04-30"),
      dayCounts: [3, 4, 5],
      dayType: "calendar",
    });
  });

  test("tries only the listed day counts in list mode", () => {
    expect(
      getCalculationInput({
        ...baseForm,
        vacationDaysMode: "list",
        minVacationDays: 0,
      }),
    ).toEqual({
      windowStart: date("2026-04-01"),
      windowEnd: date("2026-04-30"),
      dayCounts: [2, 7],
      dayType: "calendar",
    });
  });

  test.each<[string, Partial<FormData>]>([
    ["no window start", { windowStart: null }],
    ["no window end", { windowEnd: null }],
    ["a window end equal to its start", { windowEnd: date("2026-04-01") }],
    ["a zero minimum", { minVacationDays: 0 }],
    ["a zero maximum", { maxVacationDays: 0 }],
    ["a minimum above the maximum", { minVacationDays: 6 }],
  ])("returns null for %s", (_, change) => {
    expect(getCalculationInput({ ...baseForm, ...change })).toBeNull();
  });
});

describe("findVacationPeriods", () => {
  test("ranks one-day vacations by the extra days off around them", () => {
    expect(
      findVacationPeriods(
        {
          windowStart: date("2026-04-01"),
          windowEnd: date("2026-04-30"),
          dayCounts: [1],
          dayType: "calendar",
        },
        holidays,
      ),
    ).toEqual([
      period("2026-04-02", "2026-04-02", "2026-04-02", "2026-04-05"),
      period("2026-04-06", "2026-04-06", "2026-04-03", "2026-04-06"),
      period("2026-04-20", "2026-04-20", "2026-04-18", "2026-04-21"),
      period("2026-04-30", "2026-04-30", "2026-04-30", "2026-05-03"),
      period("2026-04-10", "2026-04-10", "2026-04-10", "2026-04-12"),
      period("2026-04-13", "2026-04-13", "2026-04-11", "2026-04-13"),
      period("2026-04-17", "2026-04-17", "2026-04-17", "2026-04-19"),
      period("2026-04-24", "2026-04-24", "2026-04-24", "2026-04-26"),
      period("2026-04-27", "2026-04-27", "2026-04-25", "2026-04-27"),
      period("2026-04-22", "2026-04-22", "2026-04-21", "2026-04-22"),
    ]);
  });

  test("keeps the day count order between equally good periods", () => {
    expect(
      findVacationPeriods(
        {
          windowStart: date("2026-04-01"),
          windowEnd: date("2026-04-07"),
          dayCounts: [2, 1],
          dayType: "calendar",
        },
        holidays,
      ),
    ).toEqual([
      period("2026-04-01", "2026-04-02", "2026-04-01", "2026-04-05"),
      period("2026-04-02", "2026-04-02", "2026-04-02", "2026-04-05"),
      period("2026-04-06", "2026-04-07", "2026-04-03", "2026-04-07"),
      period("2026-04-06", "2026-04-06", "2026-04-03", "2026-04-06"),
      period("2026-04-02", "2026-04-03", "2026-04-02", "2026-04-05"),
    ]);
  });

  test("warns and skips day counts that do not fit in the window", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(
      findVacationPeriods(
        {
          windowStart: date("2026-04-01"),
          windowEnd: date("2026-04-07"),
          dayCounts: [10, 1_000_000_000, 1],
          dayType: "calendar",
        },
        holidays,
      ),
    ).toEqual([
      period("2026-04-02", "2026-04-02", "2026-04-02", "2026-04-05"),
      period("2026-04-06", "2026-04-06", "2026-04-03", "2026-04-06"),
    ]);
    expect(warn.mock.calls).toEqual([
      ["No valid periods found for 10 vacation days"],
      ["No valid periods found for 1000000000 vacation days"],
    ]);
  });
});

describe("groupPeriodsByExtraDays", () => {
  test("groups periods by extra days, most extra days first", () => {
    const twoExtraFirst = period(
      "2026-04-10",
      "2026-04-10",
      "2026-04-10",
      "2026-04-12",
    );
    const threeExtra = period(
      "2026-04-02",
      "2026-04-02",
      "2026-04-02",
      "2026-04-05",
    );
    const twoExtraSecond = period(
      "2026-04-13",
      "2026-04-13",
      "2026-04-11",
      "2026-04-13",
    );

    expect(
      groupPeriodsByExtraDays([twoExtraFirst, threeExtra, twoExtraSecond]),
    ).toEqual([
      { extraDays: 3, periods: [threeExtra] },
      { extraDays: 2, periods: [twoExtraFirst, twoExtraSecond] },
    ]);
  });
});

describe("getHolidaysInWindow", () => {
  test("lists the holidays inside the window by date", () => {
    expect(
      getHolidaysInWindow([labourDay, tiradentes, goodFriday], {
        windowStart: date("2026-04-03"),
        windowEnd: date("2026-04-30"),
      }),
    ).toEqual([goodFriday, tiradentes]);
  });

  test.each([
    { windowStart: null, windowEnd: date("2026-04-30") },
    { windowStart: date("2026-04-01"), windowEnd: null },
  ])("is empty without a complete window", (window) => {
    expect(getHolidaysInWindow(holidays, window)).toEqual([]);
  });
});

describe("business days", () => {
  test("labels day counts with their kind of days", () => {
    expect(formatDayCount(1, "calendar")).toBe("1 calendar day");
    expect(formatDayCount(10, "business")).toBe("10 business days");
  });

  test.each<[string, Partial<FormData>, number[]]>([
    ["range", { vacationDaysMode: "range" }, [3, 4, 5]],
    ["list", { vacationDaysMode: "list" }, [2, 7]],
  ])("carries the business day type in %s mode", (_, change, dayCounts) => {
    expect(
      getCalculationInput({
        ...baseForm,
        ...change,
        vacationDayType: "business",
      }),
    ).toEqual({
      windowStart: date("2026-04-01"),
      windowEnd: date("2026-04-30"),
      dayCounts,
      dayType: "business",
    });
  });

  test("takes five business days from Monday to Friday between two weekends", () => {
    const [week] = findVacationPeriods(
      businessInput("2026-04-13", "2026-04-17", [5]),
      holidays,
    );

    expect(week).toEqual(
      businessPeriod("2026-04-13", "2026-04-17", "2026-04-11", "2026-04-19", 5),
    );
    expect(getTotalDaysOff(week)).toBe(9);
    expect(getExtraDays(week)).toBe(4);
  });

  test("skips the weekend inside the vacation and counts it as extra days", () => {
    const periods = findVacationPeriods(
      businessInput("2026-04-08", "2026-04-14", [5]),
      holidays,
    );

    expect(periods).toEqual([
      businessPeriod("2026-04-08", "2026-04-14", "2026-04-08", "2026-04-14", 5),
    ]);
    expect(getExtraDays(periods[0])).toBe(2);
    expect(
      findVacationPeriods(
        {
          ...businessInput("2026-04-08", "2026-04-14", [5]),
          dayType: "calendar",
        },
        holidays,
      ),
    ).toEqual([]);
  });

  test("skips holidays inside the vacation, moving its end", () => {
    expect(
      findVacationPeriods(
        businessInput("2026-04-20", "2026-04-24", [3]),
        holidays,
      ),
    ).toEqual([
      businessPeriod("2026-04-20", "2026-04-23", "2026-04-18", "2026-04-23", 3),
      businessPeriod("2026-04-22", "2026-04-24", "2026-04-21", "2026-04-26", 3),
    ]);
  });

  test("sorts and groups the periods of every day count", () => {
    const periods = findVacationPeriods(
      businessInput("2026-04-20", "2026-04-24", [3, 1]),
      holidays,
    );

    expect(periods).toEqual([
      businessPeriod("2026-04-20", "2026-04-23", "2026-04-18", "2026-04-23", 3),
      businessPeriod("2026-04-20", "2026-04-20", "2026-04-18", "2026-04-21", 1),
      businessPeriod("2026-04-22", "2026-04-24", "2026-04-21", "2026-04-26", 3),
      businessPeriod("2026-04-24", "2026-04-24", "2026-04-24", "2026-04-26", 1),
      businessPeriod("2026-04-22", "2026-04-22", "2026-04-21", "2026-04-22", 1),
    ]);
    expect(
      groupPeriodsByExtraDays(periods).map((group) => [
        group.extraDays,
        group.periods.length,
      ]),
    ).toEqual([
      [3, 3],
      [2, 1],
      [1, 1],
    ]);
  });

  test("warns about day counts whose last business day falls after the window", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(
      findVacationPeriods(
        businessInput("2026-04-13", "2026-04-17", [6, 1_000_000_000]),
        holidays,
      ),
    ).toEqual([]);
    expect(warn.mock.calls).toEqual([
      ["No valid periods found for 6 vacation days"],
      ["No valid periods found for 1000000000 vacation days"],
    ]);
  });
});

describe("getDayKind", () => {
  test("marks calendar vacation days, the days off around them and the rest", () => {
    const easter = period(
      "2026-04-06",
      "2026-04-06",
      "2026-04-03",
      "2026-04-06",
    );

    expect(getDayKind(date("2026-04-03"), easter, holidays)).toBe("extra");
    expect(getDayKind(date("2026-04-04"), easter, holidays)).toBe("extra");
    expect(getDayKind(date("2026-04-06"), easter, holidays)).toBe("vacation");
    expect(getDayKind(date("2026-04-07"), easter, holidays)).toBe("other");
    expect(getDayKind(date("2026-04-02"), easter, holidays)).toBe("other");
  });

  test("counts a weekend inside calendar days as vacation days", () => {
    const stretch = period(
      "2026-04-09",
      "2026-04-14",
      "2026-04-09",
      "2026-04-14",
    );

    expect(getDayKind(date("2026-04-11"), stretch, holidays)).toBe("vacation");
  });

  test("counts a weekend inside business days as extra days", () => {
    const stretch = businessPeriod(
      "2026-04-08",
      "2026-04-14",
      "2026-04-08",
      "2026-04-14",
      5,
    );

    expect(getDayKind(date("2026-04-11"), stretch, holidays)).toBe("extra");
    expect(getDayKind(date("2026-04-09"), stretch, holidays)).toBe("vacation");
    expect(getDayKind(date("2026-04-15"), stretch, holidays)).toBe("other");
  });
});
