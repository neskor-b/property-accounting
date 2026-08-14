/**
 * Quantities cross the IPC boundary as integer thousandths. The scale is
 * restated here because the renderer must not import from the domain zone.
 */
const quantityScale = 1000;

const quantityFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

export function formatQuantity(quantityMilli: number, unit: string): string {
  const whole = Math.trunc(quantityMilli / quantityScale);
  const fraction = Math.abs(quantityMilli % quantityScale);
  const value =
    fraction === 0
      ? quantityFormat.format(whole)
      : quantityFormat.format(quantityMilli / quantityScale);
  return `${value} ${unit}`;
}
