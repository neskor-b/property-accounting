/** Today's calendar date `YYYY-MM-DD` on this computer's clock — «сьогодні» for a local single-user app. */
export function localCalendarDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}
