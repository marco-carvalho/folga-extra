import { useMemo, useState, useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Label from "@radix-ui/react-label";
import * as Select from "@radix-ui/react-select";
import type { HolidaysTypes } from "date-holidays";
import { z } from "zod";
import {
  formDataSchema,
  holidayTypeSchema,
  plainDateSchema,
  useFormUrlState,
  vacationDayTypeSchema,
  vacationDaysModeSchema,
  HOLIDAY_TYPE_OPTIONS,
  type FormData,
  type VacationDayType,
  type VacationDaysMode,
} from "./urlState";
import {
  getCountryOptions,
  getHolidays,
  getStateOptions,
  selectOptionSchema,
} from "./holidays";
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
  vacationPeriodSchema,
  type CalculationInput,
  type DayKind,
  type VacationPeriod,
} from "./vacationPlanner";

const DAY_NAMES = Array.from({ length: 7 }, (_, i) =>
  Temporal.PlainDate.from("2024-01-07")
    .add({ days: i })
    .toLocaleString(undefined, { weekday: "short" }),
);

const reactNodeSchema = z.custom<ReactNode>();
const formDataKeySchema = formDataSchema.keyof();
const formFieldChangeSchema =
  z.custom<(name: keyof FormData, value: string) => void>();

const cardPropsSchema = z.object({
  children: reactNodeSchema,
  className: z.string().optional(),
});
type CardProps = z.infer<typeof cardPropsSchema>;

const formSectionPropsSchema = z.object({
  children: reactNodeSchema,
});
type FormSectionProps = z.infer<typeof formSectionPropsSchema>;

const tooltipPropsSchema = z.object({
  text: z.string(),
});
type TooltipProps = z.infer<typeof tooltipPropsSchema>;

const warningMessagePropsSchema = z.object({
  message: z.string(),
});
type WarningMessageProps = z.infer<typeof warningMessagePropsSchema>;

const numberInputFieldPropsSchema = z.object({
  label: z.string(),
  name: formDataKeySchema,
  value: z.number(),
  icon: z.string(),
  min: z.number().optional(),
  tooltip: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
});

const selectFieldPropsSchema = z.object({
  label: z.string(),
  name: formDataKeySchema,
  value: z.string(),
  icon: z.string(),
  options: z.array(selectOptionSchema),
  tooltip: z.string().nullable().optional(),
});

const dateFieldPropsSchema = z.object({
  label: z.string(),
  name: formDataKeySchema,
  value: plainDateSchema.nullable(),
  tooltip: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
});

const calendarMonthPropsSchema = z.object({
  month: plainDateSchema,
  period: vacationPeriodSchema,
  dayNames: z.array(z.string()),
});
type CalendarMonthProps = z.infer<typeof calendarMonthPropsSchema>;

const calendarViewPropsSchema = z.object({
  period: vacationPeriodSchema,
});
type CalendarViewProps = z.infer<typeof calendarViewPropsSchema>;

const choiceOptionSchema = z.object({
  label: z.string(),
  hint: z.string(),
});
type ChoiceOption = z.infer<typeof choiceOptionSchema>;

const choiceTogglePropsSchema = z.object({
  icon: z.string(),
  label: z.string(),
  tooltip: z.string(),
  options: z.record(z.string(), choiceOptionSchema),
  value: z.string(),
  onChange: z.custom<(value: string) => void>(),
});
type ChoiceToggleProps = z.infer<typeof choiceTogglePropsSchema>;

const VACATION_DAYS_MODE_OPTIONS: Record<VacationDaysMode, ChoiceOption> = {
  range: { label: "Range", hint: "Try every day count from min to max." },
  list: { label: "List", hint: "Try only the specific day counts you list." },
};

const VACATION_DAY_TYPE_OPTIONS: Record<VacationDayType, ChoiceOption> = {
  calendar: {
    label: "Calendar days",
    hint: "Every day of the vacation counts, weekends and holidays included.",
  },
  business: {
    label: "Business days",
    hint: "Only weekdays that are not holidays count as vacation days.",
  },
};

const numberInputFieldComponentPropsSchema = numberInputFieldPropsSchema.extend(
  {
    onChange: formFieldChangeSchema,
  },
);
type NumberInputFieldComponentProps = z.infer<
  typeof numberInputFieldComponentPropsSchema
>;

const selectFieldComponentPropsSchema = selectFieldPropsSchema.extend({
  onChange: formFieldChangeSchema,
});
type SelectFieldComponentProps = z.infer<
  typeof selectFieldComponentPropsSchema
>;

const dateFieldComponentPropsSchema = dateFieldPropsSchema.extend({
  onChange: z.custom<(date: Temporal.PlainDate | null) => void>(),
});
type DateFieldComponentProps = z.infer<typeof dateFieldComponentPropsSchema>;

const checkboxGroupPropsSchema = z.object({
  label: z.string(),
  icon: z.string(),
  options: z.array(
    z.object({
      value: holidayTypeSchema,
      label: z.string(),
      description: z.string(),
    }),
  ),
  selectedValues: z.set(holidayTypeSchema),
  onChange:
    z.custom<(value: HolidaysTypes.HolidayType, checked: boolean) => void>(),
  tooltip: z.string(),
});
type CheckboxGroupProps = z.infer<typeof checkboxGroupPropsSchema>;

function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`bg-white dark:bg-gray-800 rounded-lg shadow-md dark:shadow-gray-900/50 ${className}`}
    >
      {children}
    </div>
  );
}

function FormSection({ children }: FormSectionProps) {
  return <div className="grid grid-cols-1 gap-6">{children}</div>;
}

function Tooltip({ text }: TooltipProps) {
  return (
    <span
      className="ml-1 text-indigo-600 dark:text-indigo-400 cursor-help"
      title={text}
    >
      ⓘ
    </span>
  );
}

function WarningMessage({ message }: WarningMessageProps) {
  return (
    <div className="mt-2 p-2 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-md text-red-600 dark:text-red-400 text-sm">
      <span className="inline-block mr-2">⚠️</span>
      {message}
    </div>
  );
}

function NumberInputField({
  label,
  name,
  value,
  icon,
  min = 0,
  tooltip = null,
  errorMessage = null,
  onChange,
}: NumberInputFieldComponentProps) {
  const hasError = value <= 0;
  const inputId = useId();

  return (
    <div className="space-y-2">
      <Label.Root
        htmlFor={inputId}
        className="block text-gray-700 dark:text-gray-300"
      >
        <span className="inline-block mr-2">{icon}</span> {label}
        {tooltip && <Tooltip text={tooltip} />}
      </Label.Root>
      <input
        id={inputId}
        type="number"
        name={name}
        value={value}
        onChange={(e) => onChange(name, e.target.value)}
        min={min}
        className="w-full p-2 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-gray-100"
      />
      {hasError && errorMessage && <WarningMessage message={errorMessage} />}
    </div>
  );
}

function SelectField({
  label,
  name,
  value,
  icon,
  options,
  tooltip = null,
  onChange,
}: SelectFieldComponentProps) {
  const selectId = useId();

  return (
    <div className="space-y-2">
      <Label.Root
        htmlFor={selectId}
        className="block text-gray-700 dark:text-gray-300"
      >
        <span className="inline-block mr-2">{icon}</span> {label}
        {tooltip && <Tooltip text={tooltip} />}
      </Label.Root>
      <Select.Root
        value={value === "" ? "__empty_state__" : value}
        onValueChange={(nextValue) =>
          onChange(name, nextValue === "__empty_state__" ? "" : nextValue)
        }
      >
        <Select.Trigger
          id={selectId}
          className="w-full p-2 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-gray-100 flex items-center justify-between"
        >
          <Select.Value />
          <Select.Icon>⌄</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            position="popper"
            sideOffset={4}
            className="z-50 max-h-[min(24rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-lg"
          >
            <Select.ScrollUpButton className="flex h-6 cursor-default items-center justify-center text-gray-500 dark:text-gray-400">
              ▲
            </Select.ScrollUpButton>
            <Select.Viewport className="p-1">
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value === "" ? "__empty_state__" : option.value}
                  className="relative flex cursor-pointer select-none items-center rounded-sm py-2 pl-8 pr-3 outline-none data-[highlighted]:bg-indigo-50 dark:data-[highlighted]:bg-indigo-900/50"
                >
                  <Select.ItemIndicator className="absolute left-2">
                    ✓
                  </Select.ItemIndicator>
                  <Select.ItemText>{option.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Viewport>
            <Select.ScrollDownButton className="flex h-6 cursor-default items-center justify-center text-gray-500 dark:text-gray-400">
              ▼
            </Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}

function DateField({
  label,
  name,
  value,
  tooltip = null,
  errorMessage = null,
  onChange,
}: DateFieldComponentProps) {
  const inputId = useId();

  return (
    <div className="space-y-2">
      <Label.Root
        htmlFor={inputId}
        className="block text-gray-700 dark:text-gray-300"
      >
        {label}
        {tooltip && <Tooltip text={tooltip} />}
      </Label.Root>
      <input
        id={inputId}
        type="date"
        name={name}
        value={value ? value.toString() : ""}
        onChange={(e) => {
          const raw = e.target.value;
          onChange(raw ? Temporal.PlainDate.from(raw) : null);
        }}
        className="w-full p-2 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-gray-100"
      />
      {errorMessage && <WarningMessage message={errorMessage} />}
    </div>
  );
}

function CheckboxGroup({
  label,
  icon,
  options,
  selectedValues,
  onChange,
  tooltip,
}: CheckboxGroupProps) {
  const groupId = useId();

  return (
    <div className="space-y-2">
      <Label.Root
        id={groupId}
        className="block text-gray-700 dark:text-gray-300"
      >
        <span className="inline-block mr-2">{icon}</span> {label}
        {tooltip && <Tooltip text={tooltip} />}
      </Label.Root>
      <div
        aria-labelledby={groupId}
        className="space-y-3 p-3 border border-gray-300 dark:border-gray-600 rounded-md bg-gray-50 dark:bg-gray-700/50"
      >
        {options.map((option) => (
          <Label.Root
            key={option.value}
            htmlFor={`${groupId}-${option.value}`}
            className="flex items-start cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600/50 p-2 rounded transition-colors"
          >
            <input
              id={`${groupId}-${option.value}`}
              type="checkbox"
              checked={selectedValues.has(option.value)}
              onChange={(e) => onChange(option.value, e.target.checked)}
              className="mt-1 mr-3 h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-gray-300 dark:border-gray-500 rounded cursor-pointer"
            />
            <div className="flex-1">
              <div className="font-medium text-gray-900 dark:text-gray-100">
                {option.label}
              </div>
              <div className="text-sm text-gray-500 dark:text-gray-400">
                {option.description}
              </div>
            </div>
          </Label.Root>
        ))}
      </div>
    </div>
  );
}

function ChoiceToggle({
  icon,
  label,
  tooltip,
  options,
  value,
  onChange,
}: ChoiceToggleProps) {
  return (
    <div className="space-y-2">
      <label className="block text-gray-700 dark:text-gray-300">
        <span className="inline-block mr-2">{icon}</span> {label}
        <Tooltip text={tooltip} />
      </label>
      <div className="flex rounded-md border border-gray-300 dark:border-gray-600 overflow-hidden">
        {Object.entries(options).map(([optionValue, option]) => (
          <button
            key={optionValue}
            type="button"
            onClick={() => onChange(optionValue)}
            className={`flex-1 py-2 text-sm font-medium transition-colors ${
              value === optionValue
                ? "bg-indigo-600 text-white dark:bg-indigo-500"
                : "bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-600"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {options[value].hint}
      </p>
    </div>
  );
}

const themeToggleButtonPropsSchema = z.object({
  isDark: z.boolean(),
  onToggle: z.custom<() => void>(),
});
type ThemeToggleButtonProps = z.infer<typeof themeToggleButtonPropsSchema>;

function ThemeToggleButton({ isDark, onToggle }: ThemeToggleButtonProps) {
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={onToggle}
      className="p-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-gray-50 dark:focus:ring-offset-gray-900"
      title={label}
      aria-label={label}
    >
      {isDark ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-5 h-5"
        >
          <circle cx="12" cy="12" r="5" />
          <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
        </svg>
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-5 h-5"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )}
    </button>
  );
}

const optionsTriggerButtonPropsSchema = z.object({
  isOpen: z.boolean(),
});
type OptionsTriggerButtonProps = z.infer<
  typeof optionsTriggerButtonPropsSchema
>;

function OptionsTriggerButton({ isOpen }: OptionsTriggerButtonProps) {
  const label = isOpen ? "Close options" : "Open options";

  return (
    <Dialog.Trigger asChild>
      <button
        type="button"
        className="flex items-center justify-center p-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-gray-50 dark:focus:ring-offset-gray-900"
        title={label}
        aria-label={label}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-5 h-5"
        >
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
    </Dialog.Trigger>
  );
}

const DAY_CELL_BASE_CLASS_NAME =
  "text-sm py-1 text-gray-900 dark:text-gray-100 ";

const DAY_CELL_CLASS_NAMES: Record<DayKind, string> = {
  vacation: `${DAY_CELL_BASE_CLASS_NAME}rounded-full bg-indigo-500 text-white font-medium`,
  extra: `${DAY_CELL_BASE_CLASS_NAME}rounded-full bg-indigo-100 dark:bg-indigo-500/40 text-indigo-800 dark:text-indigo-200 font-medium`,
  other: DAY_CELL_BASE_CLASS_NAME,
};

const THEME_KEY = "vacation-calculator-theme";

function VacationCalculator() {
  const [showCalendars, setShowCalendars] = useState<boolean>(false);
  const [vacationPeriods, setVacationPeriods] = useState<VacationPeriod[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [expandedExtraDays, setExpandedExtraDays] = useState<Set<number>>(
    new Set(),
  );
  const { formData, setFormData, daysListRaw, setDaysListRaw } =
    useFormUrlState();
  const [isDark, setIsDark] = useState<boolean>(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"),
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  const [expandedPeriods, setExpandedPeriods] = useState<Set<string>>(
    new Set(),
  );

  const { workCountry, workState, windowStart, windowEnd, holidayTypes } =
    formData;
  const holidays = useMemo(
    () =>
      getHolidays({
        workCountry,
        workState,
        windowStart,
        windowEnd,
        holidayTypes,
      }),
    [windowEnd, windowStart, workCountry, workState, holidayTypes],
  );

  const handleNumberChange = (name: keyof FormData, value: string): void => {
    const numValue = value === "" ? 0 : parseInt(value, 10);
    setFormData({
      ...formData,
      [name]: numValue,
    });
  };

  const calculationInput = getCalculationInput(formData);

  const handleCalculate = (input: CalculationInput): void => {
    setVacationPeriods(findVacationPeriods(input, holidays));
    setShowCalendars(true);
    setExpandedExtraDays(new Set());
    setExpandedPeriods(new Set());
    setIsDrawerOpen(false);
  };

  const calculateOnMountRef = useRef(() => {
    if (calculationInput) {
      handleCalculate(calculationInput);
    }
  });

  useEffect(() => {
    calculateOnMountRef.current();
  }, []);

  const handleWindowStartChange = (date: Temporal.PlainDate | null): void => {
    setFormData({
      ...formData,
      windowStart: date,
    });
  };

  const handleWindowEndChange = (date: Temporal.PlainDate | null): void => {
    setFormData({
      ...formData,
      windowEnd: date,
    });
  };

  const handleHolidayTypeChange = (
    type: HolidaysTypes.HolidayType,
    checked: boolean,
  ): void => {
    const newTypes = new Set(formData.holidayTypes);
    if (checked) {
      newTypes.add(type);
    } else {
      newTypes.delete(type);
    }
    setFormData({
      ...formData,
      holidayTypes: newTypes,
    });
  };

  function CalendarMonth({ month, period, dayNames }: CalendarMonthProps) {
    const monthName = month.toLocaleString(undefined, { month: "long" });
    const year = month.year;
    const daysInMonth = month.daysInMonth;
    const firstDayOfMonth = month.with({ day: 1 }).dayOfWeek % 7;

    const days: (number | null)[] = [];
    for (let i = 0; i < firstDayOfMonth; i++) {
      days.push(null);
    }

    for (let i = 1; i <= daysInMonth; i++) {
      days.push(i);
    }

    return (
      <div className="text-center space-y-2">
        <h4 className="text-gray-900 dark:text-gray-100">
          {monthName} {year}
        </h4>
        <div className="grid grid-cols-7 gap-1">
          {dayNames.map((day) => (
            <div
              key={day}
              className="text-xs text-gray-500 dark:text-gray-400 py-1"
            >
              {day}
            </div>
          ))}

          {days.map((day, index) => {
            if (!day) {
              return (
                <div key={index} className="text-transparent py-1">
                  .
                </div>
              );
            }

            const currentDate = month.with({ day });
            const holiday = findHoliday(currentDate, holidays);

            return (
              <div
                key={index}
                className={
                  DAY_CELL_CLASS_NAMES[
                    getDayKind(currentDate, period, holidays)
                  ]
                }
                title={holiday ? holiday.name : ""}
              >
                {day} {holiday && <span>🏝️</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function CalendarView({ period }: CalendarViewProps) {
    const { offStart, offEnd, vacationStart, vacationEnd } = period;
    const months: Temporal.PlainDate[] = [];
    let currentMonth = offStart.with({ day: 1 });
    const lastMonth = offEnd.with({ day: 1 });

    while (Temporal.PlainDate.compare(currentMonth, lastMonth) <= 0) {
      months.push(currentMonth);
      currentMonth = currentMonth.add({ months: 1 });
    }

    const totalDaysOff = getTotalDaysOff(period);

    const extraDays = getExtraDays(period);

    return (
      <div className="space-y-6">
        <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Off Start
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {formatDate(offStart)}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Vacation Start
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {formatDate(vacationStart)}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Vacation End
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {formatDate(vacationEnd)}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Off End
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {formatDate(offEnd)}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Vacation Days
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {formatDayCount(period.vacationDays, period.dayType)}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Extra Days
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {extraDays}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Total Days Off
              </div>
              <div className="text-gray-900 dark:text-gray-100">
                {totalDaysOff}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {months.map((month, monthIndex) => (
            <CalendarMonth
              key={monthIndex}
              month={month}
              period={period}
              dayNames={DAY_NAMES}
            />
          ))}
        </div>

        <div className="flex items-center justify-center mt-4 space-x-6">
          <div className="flex items-center">
            <div className="w-4 h-4 bg-indigo-500 rounded-full mr-2"></div>
            <span className="text-sm text-gray-900 dark:text-gray-100">
              Vacation Days
            </span>
          </div>
          <div className="flex items-center">
            <div className="w-4 h-4 bg-indigo-100 dark:bg-indigo-700/30 rounded-full mr-2"></div>
            <span className="text-sm text-gray-900 dark:text-gray-100">
              Extra Days
            </span>
          </div>
        </div>
      </div>
    );
  }

  const countryOptions = getCountryOptions();
  const stateOptions = getStateOptions(formData.workCountry);
  const holidaysInWindow = getHolidaysInWindow(holidays, formData);
  const periodGroups = groupPeriodsByExtraDays(vacationPeriods);

  return (
    <div className="min-h-dvh bg-gray-50 dark:bg-gray-900">
      <div className="mx-auto py-6 space-y-6 container">
        <Dialog.Root open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
          {/* Header: title top left, theme + options (hamburger) top right */}
          <header className="flex justify-between items-center">
            <h1 className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
              Vacation Calculator
            </h1>
            <div className="flex items-center gap-2">
              <ThemeToggleButton isDark={isDark} onToggle={toggleTheme} />
              <OptionsTriggerButton isOpen={isDrawerOpen} />
            </div>
          </header>

          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 bg-black/20 dark:bg-black/40 z-20 data-[state=open]:animate-[dialog-overlay-show_300ms_ease-out] data-[state=closed]:animate-[dialog-overlay-hide_300ms_ease-out]" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed top-0 right-0 h-dvh w-full max-w-xs bg-white dark:bg-gray-800 shadow-xl z-30 flex flex-col overflow-hidden focus:outline-none dark:shadow-gray-950/50 data-[state=open]:animate-[dialog-content-show_300ms_ease-out] data-[state=closed]:animate-[dialog-content-hide_300ms_ease-out]"
            >
              <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 shrink-0">
                <Dialog.Title className="text-lg font-semibold text-gray-800 dark:text-gray-200">
                  Options
                </Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="p-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 focus:outline-none"
                    title="Close"
                  >
                    ✕
                  </button>
                </Dialog.Close>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-6">
                <FormSection>
                  <SelectField
                    label="Work Country"
                    name="workCountry"
                    value={formData.workCountry}
                    icon="🌎"
                    options={countryOptions}
                    tooltip="Select the country where you work"
                    onChange={(name, value) =>
                      setFormData({ ...formData, [name]: value })
                    }
                  />

                  <SelectField
                    label="Work State"
                    name="workState"
                    value={formData.workState}
                    icon="🏙️"
                    options={stateOptions}
                    tooltip="Select the state where you work"
                    onChange={(name, value) =>
                      setFormData({ ...formData, [name]: value })
                    }
                  />
                </FormSection>

                <FormSection>
                  <CheckboxGroup
                    label="Holiday Types to Consider"
                    icon="🏝️"
                    options={Object.entries(HOLIDAY_TYPE_OPTIONS).map(
                      ([value, { label, description }]) => ({
                        value: value as HolidaysTypes.HolidayType,
                        label,
                        description,
                      }),
                    )}
                    selectedValues={formData.holidayTypes}
                    onChange={handleHolidayTypeChange}
                    tooltip="Select which types of holidays should be considered as days off in the calculation"
                  />
                </FormSection>

                <FormSection>
                  <div className="space-y-2">
                    <label className="block text-gray-700 dark:text-gray-300">
                      <span className="inline-block mr-2">📅</span> Holidays in
                      window
                    </label>
                    <div className="h-48 overflow-y-auto rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700/50">
                      {formData.holidayTypes.size === 0 ? (
                        <div className="p-3 text-sm text-gray-500 dark:text-gray-400">
                          Select at least one holiday type above.
                        </div>
                      ) : holidaysInWindow.length === 0 ? (
                        <div className="p-3 text-sm text-gray-500 dark:text-gray-400">
                          No holidays in the selected window.
                        </div>
                      ) : (
                        <table className="w-full text-sm text-left">
                          <thead className="sticky top-0 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200">
                            <tr>
                              <th className="px-3 py-2 font-medium">Date</th>
                              <th className="px-3 py-2 font-medium">Name</th>
                            </tr>
                          </thead>
                          <tbody>
                            {holidaysInWindow.map((h, i) => (
                              <tr
                                key={`${h.date.toString()}-${i}`}
                                className="border-t border-gray-200 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                              >
                                <td className="px-3 py-1.5 whitespace-nowrap">
                                  {formatDate(h.date)}
                                </td>
                                <td className="px-3 py-1.5">{h.name}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </FormSection>

                <FormSection>
                  <ChoiceToggle
                    icon="📆"
                    label="Vacation Days"
                    tooltip="Range: try every count from min to max. List: try only the specific counts you enter."
                    options={VACATION_DAYS_MODE_OPTIONS}
                    value={formData.vacationDaysMode}
                    onChange={(value) =>
                      setFormData({
                        ...formData,
                        vacationDaysMode: vacationDaysModeSchema.parse(value),
                      })
                    }
                  />

                  <ChoiceToggle
                    icon="💼"
                    label="Count Days As"
                    tooltip="Calendar days: every day of the vacation counts. Business days: weekends and holidays inside the vacation do not use vacation days."
                    options={VACATION_DAY_TYPE_OPTIONS}
                    value={formData.vacationDayType}
                    onChange={(value) =>
                      setFormData({
                        ...formData,
                        vacationDayType: vacationDayTypeSchema.parse(value),
                      })
                    }
                  />

                  {formData.vacationDaysMode === "range" ? (
                    <>
                      <NumberInputField
                        label="Min Vacation Days"
                        name="minVacationDays"
                        value={formData.minVacationDays}
                        icon="📆"
                        min={1}
                        tooltip="Minimum number of vacation days to consider"
                        errorMessage="Min vacation days must be greater than 0"
                        onChange={handleNumberChange}
                      />
                      <NumberInputField
                        label="Max Vacation Days"
                        name="maxVacationDays"
                        value={formData.maxVacationDays}
                        icon="📆"
                        min={1}
                        tooltip="Maximum number of vacation days to consider"
                        errorMessage="Max vacation days must be greater than 0"
                        onChange={handleNumberChange}
                      />
                      {formData.minVacationDays > formData.maxVacationDays && (
                        <WarningMessage message="Min vacation days cannot be greater than max vacation days" />
                      )}
                    </>
                  ) : (
                    <div className="space-y-2">
                      <label className="block text-gray-700 dark:text-gray-300">
                        <span className="inline-block mr-2">📆</span> Day Counts
                        <Tooltip text="Enter the specific vacation day counts separated by commas (e.g. 5, 10, 15)" />
                      </label>
                      <input
                        type="text"
                        value={daysListRaw}
                        onChange={(e) => setDaysListRaw(e.target.value)}
                        onBlur={() => {
                          const parsed = daysListRaw
                            .split(",")
                            .map((s) => s.trim())
                            .filter((s) => s !== "")
                            .map(Number)
                            .filter((n) => !isNaN(n) && n > 0);
                          if (parsed.length > 0) {
                            setFormData({
                              ...formData,
                              vacationDaysList: parsed,
                            });
                            setDaysListRaw(parsed.join(", "));
                          }
                        }}
                        placeholder="e.g. 5, 10, 15, 20"
                        className="w-full p-2 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-gray-100"
                      />
                    </div>
                  )}
                </FormSection>

                <FormSection>
                  <DateField
                    label="Window Start"
                    name="windowStart"
                    value={formData.windowStart}
                    tooltip="Earliest date your vacation days can start; adjacent weekends and holidays may fall before it"
                    onChange={handleWindowStartChange}
                    errorMessage={getWindowStartError(formData)}
                  />
                  <DateField
                    label="Window End"
                    name="windowEnd"
                    value={formData.windowEnd}
                    tooltip="Latest date your vacation days can end; adjacent weekends and holidays may fall after it"
                    onChange={handleWindowEndChange}
                    errorMessage={getWindowEndError(formData)}
                  />
                </FormSection>
              </div>
              <div className="shrink-0 p-4 border-t border-gray-200 dark:border-gray-700">
                <button
                  type="button"
                  onClick={
                    calculationInput
                      ? () => handleCalculate(calculationInput)
                      : undefined
                  }
                  disabled={!calculationInput}
                  className={`w-full px-4 py-3 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-gray-800 ${
                    calculationInput
                      ? "bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                      : "bg-gray-400 dark:bg-gray-600 text-gray-200 cursor-not-allowed"
                  }`}
                >
                  Calculate
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Main content: results */}
        <div>
          {showCalendars ? (
            <div>
              <Card className="p-4">
                <div className="space-y-2">
                  {periodGroups.map(({ extraDays, periods }) => {
                    const isExtraDaysExpanded =
                      expandedExtraDays.has(extraDays);

                    return (
                      <div
                        key={extraDays}
                        className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden"
                      >
                        {/* Level 1: Extra Days Row */}
                        <button
                          className="w-full px-4 py-3 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-left flex items-center justify-between transition-colors"
                          onClick={() => {
                            const newExpanded = new Set(expandedExtraDays);
                            if (isExtraDaysExpanded) {
                              newExpanded.delete(extraDays);
                            } else {
                              newExpanded.add(extraDays);
                            }
                            setExpandedExtraDays(newExpanded);
                          }}
                        >
                          <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                            {extraDays} Extra Days ({periods.length} option
                            {periods.length !== 1 ? "s" : ""})
                          </span>
                          <span className="text-indigo-600 dark:text-indigo-400">
                            {isExtraDaysExpanded ? "▼" : "▶"}
                          </span>
                        </button>

                        {/* Level 2: Date Ranges (when extra days row is expanded) */}
                        {isExtraDaysExpanded && (
                          <div className="bg-white dark:bg-gray-800">
                            {periods.map((period, index) => {
                              const periodKey = `${extraDays}-${index}`;
                              const isPeriodExpanded =
                                expandedPeriods.has(periodKey);

                              return (
                                <div
                                  key={periodKey}
                                  className="border-t border-gray-200 dark:border-gray-700"
                                >
                                  {/* Date Range Row */}
                                  <button
                                    className="w-full px-6 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 text-left flex items-center justify-between transition-colors"
                                    onClick={() => {
                                      const newExpanded = new Set(
                                        expandedPeriods,
                                      );
                                      if (isPeriodExpanded) {
                                        newExpanded.delete(periodKey);
                                      } else {
                                        newExpanded.add(periodKey);
                                      }
                                      setExpandedPeriods(newExpanded);
                                    }}
                                  >
                                    <div className="flex items-center space-x-4">
                                      <span className="text-gray-700 dark:text-gray-300">
                                        {formatDate(period.vacationStart)} -{" "}
                                        {formatDate(period.vacationEnd)}
                                      </span>
                                      <span className="text-sm text-gray-500 dark:text-gray-400">
                                        (
                                        {formatDayCount(
                                          period.vacationDays,
                                          period.dayType,
                                        )}
                                        )
                                      </span>
                                    </div>
                                    <span className="text-gray-400 dark:text-gray-500">
                                      {isPeriodExpanded ? "▼" : "▶"}
                                    </span>
                                  </button>

                                  {/* Level 3: Calendar (when date range is expanded) */}
                                  {isPeriodExpanded && (
                                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-200 dark:border-gray-700">
                                      <CalendarView period={period} />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          ) : (
            <div className="flex items-center justify-center h-64 bg-white dark:bg-gray-800 rounded-lg shadow-md dark:shadow-gray-900/50">
              <div className="text-gray-400 dark:text-gray-500 text-center space-y-4">
                <div className="text-6xl">📅</div>
                <div className="text-lg">Results will appear here</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default VacationCalculator;
