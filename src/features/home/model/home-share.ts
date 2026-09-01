export function getHomeSharePercent(valueMinor: number, totalValueMinor: number): number {
  if (totalValueMinor <= 0) return 0;
  return Math.min(100, Math.max(0, (valueMinor / totalValueMinor) * 100));
}

export function formatHomeSharePercent(valueMinor: number, totalValueMinor: number): string {
  const percent = getHomeSharePercent(valueMinor, totalValueMinor);
  return `${Number(percent.toFixed(1))}%`;
}
