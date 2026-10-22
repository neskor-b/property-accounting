import { calendarDifference } from '../calendar-date';
import { formatServiceDate, formatServiceDuration } from '../inventory/inventory-service-term';
import type { MovementPrimitive } from '../operations/movement';

/**
 * The texts the template fields «Експлуатація: початок» and «Експлуатація: термін» receive for one
 * share. Pure: the current date is passed in. Both texts are empty when the share is not in service.
 */

/**
 * The date a share starts service as seen from one operation line: the operation date for
 * COMMISSION, the line's own `servedSince` for every other mechanism. `null` means the line
 * carries no service date.
 */
export function operationServiceStart(input: {
  readonly primitive: MovementPrimitive;
  readonly operationDate: string;
  readonly servedSince: string | null;
}): string | null {
  return input.primitive === 'COMMISSION' ? input.operationDate : input.servedSince;
}

/** A start after `today` reads «0 днів» because the calendar difference is never negative. */
export function shareServiceValues(input: {
  readonly servedSince: string | null;
  readonly today: string;
}): { readonly start: string; readonly term: string } {
  if (input.servedSince === null) {
    return { start: '', term: '' };
  }
  return {
    start: formatServiceDate(input.servedSince),
    term: formatServiceDuration(calendarDifference(input.servedSince, input.today)),
  };
}
