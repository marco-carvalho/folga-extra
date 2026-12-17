import { describe, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
  getDefaultFormData,
  holidayTypeSchema,
  parseFormDataFromSearch,
  replaceUrlSearch,
  serializeFormData,
  useFormUrlState,
  type FormData,
} from "./urlState";
import { date, pinToday, visit } from "./test/environment";

const TODAY = "2026-03-02";

const customForm: FormData = {
  workCountry: "PT",
  workState: "11",
  vacationDaysMode: "list",
  vacationDayType: "business",
  minVacationDays: 3,
  maxVacationDays: 9,
  vacationDaysList: [2, 4],
  windowStart: date("2026-05-01"),
  windowEnd: date("2026-08-31"),
  holidayTypes: new Set(["bank", "school"]),
};

const customSearch =
  "workCountry=PT&workState=11&vacationDaysMode=list&vacationDayType=business&minVacationDays=3&maxVacationDays=9&vacationDaysList=2%2C4&windowStart=2026-05-01&windowEnd=2026-08-31&holidayTypes=bank%2Cschool";

describe("getDefaultFormData", () => {
  test("plans public holidays in Brazil over a one-year window starting today", () => {
    pinToday(TODAY);

    expect(getDefaultFormData()).toEqual({
      workCountry: "BR",
      workState: "",
      vacationDaysMode: "range",
      vacationDayType: "calendar",
      minVacationDays: 5,
      maxVacationDays: 30,
      vacationDaysList: [5, 10, 15],
      windowStart: date("2026-03-02"),
      windowEnd: date("2027-03-02"),
      holidayTypes: new Set(["public"]),
    });
  });
});

describe("parseFormDataFromSearch", () => {
  test("returns the defaults for an empty search", () => {
    pinToday(TODAY);

    expect(parseFormDataFromSearch("")).toEqual(getDefaultFormData());
  });

  test.each([`?${customSearch}`, customSearch])(
    "reads every field from %s",
    (search) => {
      expect(parseFormDataFromSearch(search)).toEqual(customForm);
    },
  );

  test("falls back to the defaults for invalid values", () => {
    pinToday(TODAY);

    expect(
      parseFormDataFromSearch(
        "?vacationDaysMode=week&vacationDayType=weekly&minVacationDays=-2&maxVacationDays=abc&vacationDaysList=0,x&windowStart=2026-13-40&windowEnd=nope",
      ),
    ).toEqual(getDefaultFormData());
  });

  test("keeps only known holiday types and trims day counts", () => {
    expect(
      parseFormDataFromSearch(
        "?holidayTypes=bank, unknown&vacationDaysList= 3 , 7 &workCountry=",
      ),
    ).toMatchObject({
      workCountry: "",
      vacationDaysList: [3, 7],
      holidayTypes: new Set(["bank"]),
    });
  });

  test("rejects object prototype keys as holiday types", () => {
    expect(
      parseFormDataFromSearch(
        "?holidayTypes=toString,constructor,__proto__,hasOwnProperty,valueOf,school",
      ).holidayTypes,
    ).toEqual(new Set(["school"]));
  });

  test.each([
    ["", "calendar"],
    ["?vacationDayType=business", "business"],
    ["?vacationDayType=calendar", "calendar"],
    ["?vacationDayType=Business", "calendar"],
    ["?vacationDayType=", "calendar"],
  ])("reads the day type of %s as %s", (search, dayType) => {
    expect(parseFormDataFromSearch(search).vacationDayType).toBe(dayType);
  });

  test("reads an empty holiday type list as no holiday types", () => {
    expect(parseFormDataFromSearch("?holidayTypes=").holidayTypes).toEqual(
      new Set(),
    );
  });
});

describe("holidayTypeSchema", () => {
  test.each(["public", "bank", "school", "observance", "optional"])(
    "accepts %s",
    (value) => {
      expect(holidayTypeSchema.safeParse(value).success).toBe(true);
    },
  );

  test.each(["toString", "constructor", "__proto__", "unknown", 1, null])(
    "rejects %s",
    (value) => {
      expect(holidayTypeSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("serializeFormData", () => {
  test("omits every field that matches the defaults", () => {
    pinToday(TODAY);

    expect(serializeFormData(getDefaultFormData())).toBe("");
  });

  test("writes every field that differs from the defaults", () => {
    pinToday(TODAY);

    expect(serializeFormData(customForm)).toBe(customSearch);
  });

  test("writes only a non-default day type", () => {
    pinToday(TODAY);

    expect(
      serializeFormData({
        ...getDefaultFormData(),
        vacationDayType: "business",
      }),
    ).toBe("vacationDayType=business");
    expect(
      serializeFormData({
        ...getDefaultFormData(),
        vacationDayType: "calendar",
      }),
    ).toBe("");
  });

  test("round trips every field through the URL", () => {
    pinToday(TODAY);

    expect(parseFormDataFromSearch(serializeFormData(customForm))).toEqual(
      customForm,
    );
  });

  test("omits empty window dates", () => {
    pinToday(TODAY);

    expect(
      serializeFormData({
        ...getDefaultFormData(),
        windowStart: null,
        windowEnd: null,
      }),
    ).toBe("");
  });

  test("detects changed values in lists and sets of the same size", () => {
    pinToday(TODAY);

    expect(
      serializeFormData({
        ...getDefaultFormData(),
        vacationDaysList: [5, 10, 20],
        holidayTypes: new Set(["bank"]),
      }),
    ).toBe("vacationDaysList=5%2C10%2C20&holidayTypes=bank");
  });
});

describe("replaceUrlSearch", () => {
  test("replaces the search and keeps the path and hash", () => {
    visit("?a=1#top");

    replaceUrlSearch("b=2");

    expect(window.location.search).toBe("?b=2");
    expect(window.location.hash).toBe("#top");
  });

  test("leaves the history untouched when the search does not change", () => {
    visit("?a=1");
    const replaceState = vi.spyOn(window.history, "replaceState");

    replaceUrlSearch("a=1");

    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe("useFormUrlState", () => {
  test("reads the form from the URL and writes it back in canonical form", async () => {
    pinToday(TODAY);
    visit("?vacationDaysMode=list&vacationDaysList=4,8&holidayTypes=public");

    const { result } = await renderHook(() => useFormUrlState());

    expect(result.current.formData.vacationDaysList).toEqual([4, 8]);
    expect(result.current.daysListRaw).toBe("4, 8");
    await expect
      .poll(() => window.location.search)
      .toBe("?vacationDaysMode=list&vacationDaysList=4%2C8");
  });

  test("follows browser navigation until it unmounts", async () => {
    pinToday(TODAY);
    const { result, unmount } = await renderHook(() => useFormUrlState());
    const removeEventListener = vi.spyOn(window, "removeEventListener");

    visit("?vacationDaysList=6,12");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await expect.poll(() => result.current.daysListRaw).toBe("6, 12");
    expect(result.current.formData.vacationDaysList).toEqual([6, 12]);

    await unmount();

    expect(removeEventListener).toHaveBeenCalledWith(
      "popstate",
      expect.any(Function),
    );
  });
});
