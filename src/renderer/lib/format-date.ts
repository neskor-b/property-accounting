import dayjs from 'dayjs';

/** Calendar date for display: `06.10.2026`. Takes an ISO date or timestamp. */
export function formatDate(isoDate: string): string {
  return dayjs(isoDate).format('DD.MM.YYYY');
}

/** Timestamp for display in local time: `06.10.2026 09:05`. */
export function formatDateTime(isoTimestamp: string): string {
  return dayjs(isoTimestamp).format('DD.MM.YYYY HH:mm');
}
