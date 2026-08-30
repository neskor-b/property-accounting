/** Місце й особа не мають власного екрана (§8), тому лишаються текстом. */
export function formatHolderLabel(
  locationName: string | null,
  personName: string | null,
): string {
  if (locationName === null) {
    return '—';
  }
  return personName === null ? locationName : `${locationName} (${personName})`;
}
