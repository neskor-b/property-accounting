import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  calendarDifference,
  subtractCalendarMonths,
} from '../../src/domain/calendar-date';

describe('calendar arithmetic', () => {
  it('adds and subtracts days across months and leap years', () => {
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addCalendarDays('2025-03-01', -1)).toBe('2025-02-28');
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
  });

  it('clamps the day when subtracting months', () => {
    expect(subtractCalendarMonths('2026-03-31', 1)).toBe('2026-02-28');
    expect(subtractCalendarMonths('2024-03-31', 1)).toBe('2024-02-29');
    expect(subtractCalendarMonths('2026-01-15', 13)).toBe('2024-12-15');
  });

  it('measures the spec example backwards from the end date', () => {
    expect(calendarDifference('2025-06-01', '2026-10-04')).toEqual({
      years: 1,
      months: 4,
      days: 3,
    });
  });

  it('gives zero for equal dates and for a start after the end', () => {
    expect(calendarDifference('2026-10-04', '2026-10-04')).toEqual({
      years: 0,
      months: 0,
      days: 0,
    });
    expect(calendarDifference('2026-10-05', '2026-10-04')).toEqual({
      years: 0,
      months: 0,
      days: 0,
    });
  });

  it('reads 28.02 → 31.03 as exactly one month', () => {
    expect(calendarDifference('2026-02-28', '2026-03-31')).toEqual({
      years: 0,
      months: 1,
      days: 0,
    });
  });

  it('round-trips every term with at most 27 days', () => {
    for (const today of ['2026-03-31', '2024-02-29', '2026-10-04', '2026-01-31']) {
      for (const term of [
        { years: 0, months: 1, days: 0 },
        { years: 2, months: 11, days: 27 },
        { years: 0, months: 0, days: 5 },
      ]) {
        const since = addCalendarDays(
          subtractCalendarMonths(today, term.years * 12 + term.months),
          -term.days,
        );
        expect(calendarDifference(since, today)).toEqual(term);
      }
    }
  });
});
