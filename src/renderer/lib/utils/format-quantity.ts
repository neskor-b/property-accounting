/**
 * Quantities cross the IPC boundary as integer thousandths. The scale is
 * restated here because the renderer must not import from the domain zone.
 */
const quantityScale = 1000;

const quantityFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

/** The number alone, for a phrase that names the unit once or not at all («в експлуатації 20 з 25»). */
export function formatQuantityNumber(quantityMilli: number): string {
  const whole = Math.trunc(quantityMilli / quantityScale);
  const fraction = Math.abs(quantityMilli % quantityScale);
  return fraction === 0
    ? quantityFormat.format(whole)
    : quantityFormat.format(quantityMilli / quantityScale);
}

export function formatQuantity(quantityMilli: number, unit: string): string {
  return `${formatQuantityNumber(quantityMilli)} ${unit}`;
}
