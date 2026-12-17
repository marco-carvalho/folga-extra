import { describe, expect, test } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { render } from "vitest-browser-react";
import App from "./App";
import { pinToday, visit } from "./test/environment";

const APRIL_ONE_DAY_PLAN =
  "?windowStart=2026-04-01&windowEnd=2026-04-30&vacationDaysMode=list&vacationDaysList=1";

async function renderApp(search: string): Promise<void> {
  pinToday("2026-03-02");
  visit(search);
  await render(<App />);
}

async function openOptions(): Promise<Locator> {
  await page.getByRole("button", { name: "Open options" }).click();
  return page.getByRole("dialog", { name: "Options" });
}

function button(name: string | RegExp): Locator {
  return page.getByRole("button", { name });
}

function field(role: "spinbutton" | "combobox", name: RegExp): Locator {
  return page.getByRole(role, { name });
}

function dateField(name: RegExp): Locator {
  return page.getByLabelText(name);
}

function warning(message: string): Locator {
  return page.getByText(`⚠️${message}`);
}

function holidayType(name: RegExp): Locator {
  return page.getByRole("checkbox", { name });
}

async function selectOption(combobox: Locator, option: string): Promise<void> {
  await combobox.click();
  await expect
    .poll(() => document.activeElement?.getAttribute("role"))
    .toBe("option");
  await userEvent.keyboard(option);
  await expect.poll(() => document.activeElement?.textContent).toBe(option);
  await userEvent.keyboard("{Enter}");
}

describe("results", () => {
  test("ranks the periods of a shared planner link on load", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);

    await expect
      .element(button(/^3 Extra Days \(4 options\)▶$/))
      .toBeInTheDocument();
    await expect
      .element(button(/^2 Extra Days \(5 options\)▶$/))
      .toBeInTheDocument();
    await expect
      .element(button(/^1 Extra Days \(1 option\)▶$/))
      .toBeInTheDocument();
    expect(page.getByText("Results will appear here").query()).toBeNull();
  });

  test("expands a period into its calendar and collapses it again", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);

    await button(/^3 Extra Days \(4 options\)▶$/).click();
    await expect
      .element(button(/^02\/04\/2026 - 02\/04\/2026\(1 calendar day\)/))
      .toBeInTheDocument();
    await expect
      .element(button(/^06\/04\/2026 - 06\/04\/2026/))
      .toBeInTheDocument();
    await expect
      .element(button(/^20\/04\/2026 - 20\/04\/2026/))
      .toBeInTheDocument();

    await button(/^30\/04\/2026 - 30\/04\/2026/).click();

    await expect
      .element(page.getByRole("heading", { name: "April 2026" }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("heading", { name: "May 2026" }))
      .toBeInTheDocument();
    await expect.element(page.getByText("03/05/2026")).toBeInTheDocument();
    await expect
      .element(page.getByTitle("Dia do trabalhador"))
      .toHaveClass(/bg-indigo-100/);
    await expect
      .element(page.getByTitle("Dia de Tiradentes"))
      .not.toHaveClass(/rounded-full/);
    await expect.element(page.getByText("Total Days Off")).toBeInTheDocument();

    await button(/^30\/04\/2026 - 30\/04\/2026\(1 calendar day\) ▼$/).click();
    await expect
      .element(page.getByRole("heading", { name: "May 2026" }))
      .not.toBeInTheDocument();

    await button(/^3 Extra Days \(4 options\)▼$/).click();
    await expect
      .element(button(/^02\/04\/2026 - 02\/04\/2026/))
      .not.toBeInTheDocument();
  });

  test("waits for valid options before planning", async () => {
    await renderApp(
      "?minVacationDays=10&maxVacationDays=5&windowStart=2026-04-01&windowEnd=2026-04-30",
    );

    await expect
      .element(page.getByText("Results will appear here"))
      .toBeInTheDocument();

    const options = await openOptions();
    await expect
      .element(
        warning("Min vacation days cannot be greater than max vacation days"),
      )
      .toBeInTheDocument();
    await expect.element(button("Calculate")).toBeDisabled();
    await expect.element(page.getByTitle("Close options")).toBeInTheDocument();

    await field("spinbutton", /Max Vacation Days/).fill("12");
    await button("Calculate").click();

    await expect.element(options).not.toBeInTheDocument();
    await expect.element(button(/Extra Days/).first()).toBeInTheDocument();
    expect(window.location.search).toContain("maxVacationDays=12");
  });
});

describe("options", () => {
  test("closes without planning", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);
    const options = await openOptions();

    await page.getByTitle("Close", { exact: true }).click();

    await expect.element(options).not.toBeInTheDocument();
    await expect.element(button("Open options")).toBeInTheDocument();
  });

  test("validates the vacation day range", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN.replace("list", "range"));
    await openOptions();
    const min = field("spinbutton", /Min Vacation Days/);
    const max = field("spinbutton", /Max Vacation Days/);

    await min.fill("");
    await expect.element(min).toHaveValue(0);
    await expect
      .element(warning("Min vacation days must be greater than 0"))
      .toBeInTheDocument();
    await expect.element(button("Calculate")).toBeDisabled();

    await min.fill("3");
    await max.fill("0");
    await expect
      .element(warning("Min vacation days must be greater than 0"))
      .not.toBeInTheDocument();
    await expect
      .element(warning("Max vacation days must be greater than 0"))
      .toBeInTheDocument();

    await max.fill("4");
    await expect.element(button("Calculate")).toBeEnabled();
  });

  test("validates the window dates", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);
    await openOptions();
    const windowStart = dateField(/Window Start/);
    const windowEnd = dateField(/Window End/);

    await windowStart.fill("");
    await expect
      .element(warning("Please enter a valid window start"))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("No holidays in the selected window."))
      .toBeInTheDocument();
    await expect.element(button("Calculate")).toBeDisabled();

    await windowStart.fill("2026-04-01");
    await windowEnd.fill("2026-03-01");
    await expect
      .element(warning("Window end must be after window start"))
      .toBeInTheDocument();

    await windowEnd.fill("");
    await expect
      .element(warning("Please enter a valid window end"))
      .toBeInTheDocument();
    await expect.element(button("Calculate")).toBeDisabled();

    await windowEnd.fill("2026-05-31");
    await expect.element(button("Calculate")).toBeEnabled();
    expect(window.location.search).toContain("windowEnd=2026-05-31");
  });

  test("lists the holidays of the selected types in the window", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);
    const options = await openOptions();
    const rows = options.getByRole("row");

    await expect
      .element(rows.nth(1))
      .toHaveTextContent("03/04/2026Sexta-Feira Santa");
    await expect
      .element(rows.nth(2))
      .toHaveTextContent("21/04/2026Dia de Tiradentes");

    await holidayType(/Observances/).click();
    await expect.element(rows.nth(2)).toHaveTextContent("05/04/2026Páscoa");

    await holidayType(/Bank Holidays/).click();
    await holidayType(/Public Holidays/).click();
    await holidayType(/Observances/).click();
    await expect.element(holidayType(/Bank Holidays/)).toBeChecked();
    await expect
      .element(options.getByText("No holidays in the selected window."))
      .toBeInTheDocument();

    await holidayType(/Bank Holidays/).click();
    await expect
      .element(options.getByText("Select at least one holiday type above."))
      .toBeInTheDocument();
    expect(window.location.search).toMatch(/holidayTypes=$/);
  });

  test("ignores object prototype keys as holiday types in a planner link", async () => {
    await renderApp(`${APRIL_ONE_DAY_PLAN}&holidayTypes=toString,constructor`);
    const options = await openOptions();

    await expect
      .element(options.getByText("Select at least one holiday type above."))
      .toBeInTheDocument();
    for (const name of [
      /Public Holidays/,
      /Bank Holidays/,
      /School Holidays/,
      /Observances/,
      /Optional Holidays/,
    ]) {
      await expect.element(holidayType(name)).not.toBeChecked();
    }
  });

  test("switches between a range and a list of day counts", async () => {
    await renderApp("?windowStart=2026-04-01&windowEnd=2026-04-30");
    await openOptions();
    await expect
      .element(page.getByText("Try every day count from min to max."))
      .toBeInTheDocument();

    await button("List").click();
    const dayCounts = page.getByPlaceholder("e.g. 5, 10, 15, 20");
    await expect
      .element(page.getByText("Try only the specific day counts you list."))
      .toBeInTheDocument();
    await expect.element(dayCounts).toHaveValue("5, 10, 15");

    await dayCounts.fill("2, x, 0, 3");
    await userEvent.tab();
    await expect.element(dayCounts).toHaveValue("2, 3");
    expect(window.location.search).toContain("vacationDaysList=2%2C3");

    await dayCounts.fill("abc");
    await userEvent.tab();
    await expect.element(dayCounts).toHaveValue("abc");
    expect(window.location.search).toContain("vacationDaysList=2%2C3");

    await button("Range").click();
    await expect
      .element(field("spinbutton", /Min Vacation Days/))
      .toHaveValue(5);
    expect(window.location.search).not.toContain("vacationDaysMode");
  });

  test("picks the work country and state", async () => {
    await renderApp("");
    const options = await openOptions();
    const state = field("combobox", /Work State/);

    await expect.element(state).toHaveTextContent("-⌄");
    await selectOption(state, "Rio de Janeiro");
    await expect.element(state).toHaveTextContent("Rio de Janeiro⌄");
    await expect
      .element(options.getByText("Dia de São Jorge"))
      .toBeInTheDocument();
    expect(window.location.search).toBe("?workState=RJ");

    await selectOption(state, "-");
    await expect
      .element(options.getByText("Dia de São Jorge"))
      .not.toBeInTheDocument();
    expect(window.location.search).toBe("");

    await selectOption(field("combobox", /Work Country/), "Portugal");
    await expect
      .element(field("combobox", /Work Country/))
      .toHaveTextContent("Portugal⌄");
    expect(window.location.search).toBe("?workCountry=PT");
  });
});

describe("day type", () => {
  test("switches between calendar and business days and relabels the results", async () => {
    await renderApp(
      "?windowStart=2026-04-08&windowEnd=2026-04-14&vacationDaysMode=list&vacationDaysList=5",
    );
    await expect
      .element(page.getByText("Results will appear here"))
      .not.toBeInTheDocument();
    expect(button(/Extra Days/).query()).toBeNull();

    await openOptions();
    await expect
      .element(
        page.getByText(
          "Every day of the vacation counts, weekends and holidays included.",
        ),
      )
      .toBeInTheDocument();

    await button("Business days").click();
    await expect
      .element(
        page.getByText(
          "Only weekdays that are not holidays count as vacation days.",
        ),
      )
      .toBeInTheDocument();
    expect(window.location.search).toContain("vacationDayType=business");

    await button("Calculate").click();
    await button(/^2 Extra Days \(1 option\)▶$/).click();
    await button(/^08\/04\/2026 - 14\/04\/2026\(5 business days\)/).click();

    await expect
      .element(page.getByText("5 business days", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("11", { exact: true }))
      .toHaveClass(/bg-indigo-100/);
    await expect
      .element(page.getByText("9", { exact: true }))
      .toHaveClass(/bg-indigo-500/);

    await openOptions();
    await button("Calendar days").click();
    expect(window.location.search).not.toContain("vacationDayType");
    await button("Calculate").click();

    await expect.element(button(/Extra Days/)).not.toBeInTheDocument();
  });

  test("opens a business-day planner link in range mode", async () => {
    await renderApp(
      "?windowStart=2026-04-13&windowEnd=2026-04-17&minVacationDays=4&maxVacationDays=5&vacationDayType=business",
    );

    await button(/^4 Extra Days \(1 option\)▶$/).click();
    await button(/^2 Extra Days \(2 options\)▶$/).click();

    await expect
      .element(button(/^13\/04\/2026 - 17\/04\/2026\(5 business days\)/))
      .toBeInTheDocument();
    await expect
      .element(button(/^13\/04\/2026 - 16\/04\/2026\(4 business days\)/))
      .toBeInTheDocument();
    await expect
      .element(button(/^14\/04\/2026 - 17\/04\/2026\(4 business days\)/))
      .toBeInTheDocument();
  });
});

describe("theme", () => {
  test("switches to dark mode and back, remembering the choice", async () => {
    await renderApp(APRIL_ONE_DAY_PLAN);

    await button("Switch to dark mode").click();
    await expect.element(button("Switch to light mode")).toBeInTheDocument();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("vacation-calculator-theme")).toBe("dark");

    await button("Switch to light mode").click();
    await expect.element(button("Switch to dark mode")).toBeInTheDocument();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("vacation-calculator-theme")).toBe("light");
  });

  test("starts in the theme already applied to the page", async () => {
    document.documentElement.classList.add("dark");

    await renderApp(APRIL_ONE_DAY_PLAN);

    await expect.element(button("Switch to light mode")).toBeInTheDocument();
  });
});
