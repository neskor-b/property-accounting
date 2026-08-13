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
  const maximumDay = month === 2 && isLeapYear(year)
    ? standardMaximumDay + 1
    : standardMaximumDay;
  return day >= 1 && day <= maximumDay;
}
