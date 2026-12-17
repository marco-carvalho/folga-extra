import { describe, expect, test } from "vitest";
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
