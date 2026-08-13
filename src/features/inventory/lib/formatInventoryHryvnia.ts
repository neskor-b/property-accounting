const hryvniaCurrencyFormat = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' });
const hryvniaIntegerFormat = new Intl.NumberFormat('uk-UA');

export function formatInventoryHryvnia(minorUnits: number): string {
  const absoluteMinorUnits = Math.abs(minorUnits);
  const paddedMinorUnits = String(absoluteMinorUnits).padStart(3, '0');
  const wholeHryvnias = Number(paddedMinorUnits.slice(0, -2));
  const fractionalHryvnias = paddedMinorUnits.slice(-2);
  const formattedHryvnias = hryvniaCurrencyFormat.formatToParts(0).map((part) => {
    if (part.type === 'integer') {
      return hryvniaIntegerFormat.format(wholeHryvnias);
    }
    if (part.type === 'fraction') {
      return fractionalHryvnias;
    }
    return part.value;
  }).join('');
  return minorUnits < 0 ? `−${formattedHryvnias}` : formattedHryvnias;
}
