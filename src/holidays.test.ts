import { describe, expect, inject, test } from "vitest";
import {
  getCountryOptions,
  getHolidays,
  getStateOptions,
  type HolidayQuery,
} from "./holidays";
import { date } from "./test/environment";

const brazil: HolidayQuery = {
  workCountry: "BR",
  workState: "",
  windowStart: date("2026-01-01"),
  windowEnd: date("2026-12-31"),
  holidayTypes: new Set(["public"]),
};

function describeHolidays(query: HolidayQuery): string[] {
  return getHolidays(query).map(
    (holiday) => `${holiday.date.toString()} ${holiday.name}`,
  );
}

describe("getCountryOptions", () => {
  test("lists every country sorted by name", () => {
    const options = getCountryOptions();
    const labels = options.map((option) => option.label);

    expect(options).toContainEqual({ value: "BR", label: "Brasil" });
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  });
});

describe("getStateOptions", () => {
  test("has no options without a country", () => {
    expect(getStateOptions("")).toEqual([]);
  });

  test("offers an empty choice before the sorted states", () => {
    const options = getStateOptions("BR");

    expect(options[0]).toEqual({ value: "", label: "-" });
    expect(options).toContainEqual({ value: "SP", label: "São Paulo" });
    expect(options).toHaveLength(28);
  });

  test("offers only the empty choice for a country without states", () => {
    expect(getStateOptions("XX")).toEqual([{ value: "", label: "-" }]);
  });
});

describe("getHolidays", () => {
  test("runs in the time zone of its browser project", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      inject("timeZone"),
    );
  });

  test("lists the selected holiday types of the country", () => {
    expect(describeHolidays(brazil)).toEqual([
      "2026-01-01 Ano Novo",
      "2026-04-03 Sexta-Feira Santa",
      "2026-04-21 Dia de Tiradentes",
      "2026-05-01 Dia do trabalhador",
      "2026-09-07 Dia da Independência",
      "2026-10-04 Dia de Eleição",
      "2026-10-12 Nossa Senhora Aparecida",
      "2026-10-25 Dia de Eleição",
      "2026-11-02 Dia de Finados",
      "2026-11-15 Proclamação da República",
      "2026-11-20 Dia da Consciência Negra",
      "2026-12-25 Natal",
    ]);
  });

  test("adds the holidays of the state", () => {
    expect(describeHolidays({ ...brazil, workState: "SP" })).toContain(
      "2026-07-09 Revolução Constitucionalista",
    );
  });

  test("expands multi-day holidays and skips the ones shorter than a day", () => {
    expect(
      describeHolidays({
        ...brazil,
        holidayTypes: new Set(["optional"]),
      }),
    ).toEqual([
      "2026-02-14 Carnaval",
      "2026-02-15 Carnaval",
      "2026-12-24 Noite de Natal",
      "2026-12-31 Véspera de Ano Novo",
    ]);
  });

  test("dates holidays that start at sunset on their calendar day", () => {
    expect(
      getHolidays({ ...brazil, workCountry: "AE" }).map((holiday) =>
        holiday.date.toString(),
      ),
    ).toEqual([
      "2026-01-01",
      "2026-01-16",
      "2026-02-18",
      "2026-03-20",
      "2026-03-21",
      "2026-03-22",
      "2026-05-27",
      "2026-05-28",
      "2026-05-29",
      "2026-06-16",
      "2026-08-25",
      "2026-12-02",
    ]);
  });

  test("keeps a holiday on the day its clocks change", () => {
    expect(
      describeHolidays({
        ...brazil,
        workCountry: "DE",
        windowStart: date("2024-03-01"),
        windowEnd: date("2024-04-30"),
        holidayTypes: new Set(["observance"]),
      }),
    ).toContain("2024-03-31 Ostersonntag");
  });

  test("covers every year of the window", () => {
    expect(
      describeHolidays({
        ...brazil,
        windowStart: date("2026-12-01"),
        windowEnd: date("2027-01-31"),
      }),
    ).toEqual(
      expect.arrayContaining(["2026-12-25 Natal", "2027-01-01 Ano Novo"]),
    );
  });

  test.each([
    { ...brazil, windowStart: null },
    { ...brazil, windowEnd: null },
  ])("is empty without a complete window", (query) => {
    expect(getHolidays(query)).toEqual([]);
  });

  test("is empty for an unknown country", () => {
    expect(getHolidays({ ...brazil, workCountry: "XX" })).toEqual([]);
  });
});
