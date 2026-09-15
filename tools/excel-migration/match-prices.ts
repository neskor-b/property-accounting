import type { ReportLine } from './parse-report';

export type PriceRow = {
  readonly person: string;
  readonly name: string;
  readonly unit: string;
  readonly priceMinor: number;
  readonly quantity: number;
};

export type PricedReportLine = ReportLine & {
  readonly unit: string;
  readonly priceMinor: number;
  readonly matchedName: string;
};

function fold(value: string): string {
  return value
    .toLocaleLowerCase('uk-UA')
    .replace(/[«»"'’`]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Три проходи в порядку спадання певності: назва й кількість, потім назва з
 * будь-якою кількістю (позиція, розбита у відомості на кілька партій однієї
 * ціни), потім префікс назви (перенос рядка в скані обрізав хвіст).
 */
export function matchReportToPrices(
  lines: readonly ReportLine[],
  prices: readonly PriceRow[],
): { readonly priced: readonly PricedReportLine[]; readonly unmatched: readonly ReportLine[] } {
  const priced: PricedReportLine[] = [];
  const unmatched: ReportLine[] = [];

  for (const line of lines) {
    const scope = prices.filter((price) => price.person === line.person);
    const folded = fold(line.name);
    const candidate =
      scope.find((price) => fold(price.name) === folded && price.quantity === line.quantity) ??
      scope.find((price) => fold(price.name) === folded) ??
      scope.find((price) => fold(price.name).startsWith(folded) || folded.startsWith(fold(price.name)));

    if (candidate === undefined) {
      unmatched.push(line);
      continue;
    }
    priced.push({ ...line, unit: candidate.unit, priceMinor: candidate.priceMinor, matchedName: candidate.name });
  }

  return { priced, unmatched };
}
