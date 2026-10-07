/** A place and a person have no screen of their own (§8), so they stay as text. */
export function formatHolderLabel(
  locationName: string | null,
  personName: string | null,
): string {
  if (locationName === null) {
    return '—';
  }
  return personName === null ? locationName : `${locationName} (${personName})`;
}
