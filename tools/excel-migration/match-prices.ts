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

function sameOutcome(left: PriceRow, right: PriceRow): boolean {
  return left.unit === right.unit && left.priceMinor === right.priceMinor;
}

function deterministicCandidate(candidates: readonly PriceRow[]): PriceRow {
  return [...candidates].sort((left, right) =>
    left.name.localeCompare(right.name, 'uk-UA') ||
    left.unit.localeCompare(right.unit, 'uk-UA') ||
    left.priceMinor - right.priceMinor ||
    left.quantity - right.quantity,
  )[0];
}

function compatibleCandidate(candidates: readonly PriceRow[]): PriceRow | undefined {
  if (candidates.length === 0 || !candidates.every((candidate) => sameOutcome(candidates[0], candidate))) {
    return undefined;
  }
  return deterministicCandidate(candidates);
}

/**
 * Зіставлення дозволене лише за непорожньою нормалізованою точною назвою в
 * межах однієї особи. Точна кількість має пріоритет; інакше кілька партій
 * приймаються лише за точної сумарної кількості та однакової ціни й одиниці.
 */
export function matchReportToPrices(
  lines: readonly ReportLine[],
  prices: readonly PriceRow[],
): { readonly priced: readonly PricedReportLine[]; readonly unmatched: readonly ReportLine[] } {
  const priced: PricedReportLine[] = [];
  const unmatched: ReportLine[] = [];

  for (const line of lines) {
    const folded = fold(line.name);
    if (folded === '') {
      unmatched.push(line);
      continue;
    }
    const candidates = prices.filter((price) => price.person === line.person && fold(price.name) === folded);
    const exact = candidates.filter((price) => price.quantity === line.quantity);
    const candidate = exact.length > 0
      ? compatibleCandidate(exact)
      : candidates.reduce((sum, price) => sum + price.quantity, 0) === line.quantity
        ? compatibleCandidate(candidates)
        : undefined;

    if (candidate === undefined) {
      unmatched.push(line);
      continue;
    }
    priced.push({ ...line, unit: candidate.unit, priceMinor: candidate.priceMinor, matchedName: candidate.name });
  }

  return { priced, unmatched };
}
