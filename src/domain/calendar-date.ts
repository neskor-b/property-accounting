const ISO_CALENDAR_DATE = /^(?!0000)(\d{4})-(\d{2})-(\d{2})$/u;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function isValidCalendarDate(calendarDate: string): boolean {
  const matched = ISO_CALENDAR_DATE.exec(calendarDate);
  if (!matched) {
    return false;
  }

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const standardMaximumDay = DAYS_IN_MONTH[month - 1];
  if (standardMaximumDay === undefined) {
    return false;
  }
  const maximumDay = month === 2 && isLeapYear(year) ? standardMaximumDay + 1 : standardMaximumDay;
  return day >= 1 && day <= maximumDay;
}

export type CalendarDuration = {
  readonly years: number;
  readonly months: number;
  readonly days: number;
};

type CalendarParts = { readonly year: number; readonly month: number; readonly day: number };

function splitCalendarDate(calendarDate: string): CalendarParts {
  return {
    year: Number(calendarDate.slice(0, 4)),
    month: Number(calendarDate.slice(5, 7)),
    day: Number(calendarDate.slice(8, 10)),
  };
}

function joinCalendarDate({ year, month, day }: CalendarParts): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function lastDayOfMonth(year: number, month: number): number {
  const standardLastDay = DAYS_IN_MONTH[month - 1] ?? 31;
  return month === 2 && isLeapYear(year) ? standardLastDay + 1 : standardLastDay;
}

// Days-from-civil: days since 1970-01-01 in the proleptic Gregorian calendar.
function toDayNumber(calendarDate: string): number {
  const { year, month, day } = splitCalendarDate(calendarDate);
  const shiftedYear = month <= 2 ? year - 1 : year;
  const era = Math.floor(shiftedYear / 400);
  const yearOfEra = shiftedYear - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function fromDayNumber(dayNumber: number): string {
  const shifted = dayNumber + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPrime = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1;
  const month = monthPrime < 10 ? monthPrime + 3 : monthPrime - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return joinCalendarDate({ year, month, day });
}

export function addCalendarDays(calendarDate: string, days: number): string {
  return fromDayNumber(toDayNumber(calendarDate) + days);
}

export function subtractCalendarMonths(calendarDate: string, months: number): string {
  const { year, month, day } = splitCalendarDate(calendarDate);
  const monthIndex = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonth = monthIndex - targetYear * 12 + 1;
  return joinCalendarDate({
    year: targetYear,
    month: targetMonth,
    day: Math.min(day, lastDayOfMonth(targetYear, targetMonth)),
  });
}

// Counted backwards from `to`, the same subtraction that turns a manual term
// into a start date, so a manually entered term reads back unchanged.
export function calendarDifference(from: string, to: string): CalendarDuration {
  if (from >= to) {
    return { years: 0, months: 0, days: 0 };
  }
  const start = splitCalendarDate(from);
  const end = splitCalendarDate(to);
  let months = (end.year - start.year) * 12 + (end.month - start.month);
  while (months > 0 && subtractCalendarMonths(to, months) < from) {
    months -= 1;
  }
  return {
    years: Math.floor(months / 12),
    months: months % 12,
    days: toDayNumber(subtractCalendarMonths(to, months)) - toDayNumber(from),
  };
}
