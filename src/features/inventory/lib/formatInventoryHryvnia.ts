const hryvnia = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' });

export function formatInventoryHryvnia(minorUnits: number): string {
  return hryvnia.format(minorUnits / 100);
}
