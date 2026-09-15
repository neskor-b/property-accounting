import type { ReportLine } from './parse-report';
import { toMilli } from './parse-workbook';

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

type ScaledPriceRow = {
  readonly price: PriceRow;
  readonly quantityMilli: number;
};

type ScaledReportLine = {
  readonly index: number;
  readonly line: ReportLine;
  readonly quantityMilli: number;
};

function fold(value: string): string {
  return value
    .toLocaleLowerCase('uk-UA')
    .replace(/[«»"'’`]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function sameOutcome(left: ScaledPriceRow, right: ScaledPriceRow): boolean {
  return left.price.unit === right.price.unit && left.price.priceMinor === right.price.priceMinor;
}

function compareScaledQuantities(left: number, right: number): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareCandidates(left: ScaledPriceRow, right: ScaledPriceRow): number {
  return (
    left.price.name.localeCompare(right.price.name, 'uk-UA') ||
    left.price.unit.localeCompare(right.price.unit, 'uk-UA') ||
    left.price.priceMinor - right.price.priceMinor ||
    compareScaledQuantities(left.quantityMilli, right.quantityMilli)
  );
}

function deterministicCandidate(candidates: readonly ScaledPriceRow[]): ScaledPriceRow {
  return [...candidates].sort(compareCandidates)[0];
}

function groupKey(person: string, name: string): string | undefined {
  const foldedPerson = fold(person);
  const foldedName = fold(name);
  if (foldedPerson === '' || foldedName === '') return undefined;
  return `${foldedPerson}\u0000${foldedName}`;
}

function totalQuantity(rows: readonly { readonly quantityMilli: number }[]): bigint {
  return rows.reduce((total, row) => total + BigInt(row.quantityMilli), 0n);
}

function matchGroup(
  lines: readonly ScaledReportLine[],
  candidates: readonly ScaledPriceRow[],
): readonly ScaledPriceRow[] | undefined {
  if (candidates.length === 0) return undefined;
  if (candidates.every((candidate) => sameOutcome(candidates[0], candidate))) {
    if (totalQuantity(candidates) !== totalQuantity(lines)) return undefined;
    const outcome = deterministicCandidate(candidates);
    return lines.map(() => outcome);
  }

  if (candidates.length !== lines.length) return undefined;
  const remaining = [...candidates].sort(compareCandidates);
  const matched: ScaledPriceRow[] = [];
  for (const line of lines) {
    const candidateIndex = remaining.findIndex(
      (candidate) => candidate.quantityMilli === line.quantityMilli,
    );
    if (candidateIndex < 0) return undefined;
    matched.push(remaining[candidateIndex]);
    remaining.splice(candidateIndex, 1);
  }
  return matched;
}

/**
 * Зіставлення вирішується атомарно для кожної непорожньої нормалізованої
 * пари «особа + точна назва». Партії з однаковою ціною й одиницею можуть
 * агрегуватися за точної сумарної кількості; різні результати вимагають повної bijection.
 */
export function matchReportToPrices(
  lines: readonly ReportLine[],
  prices: readonly PriceRow[],
): { readonly priced: readonly PricedReportLine[]; readonly unmatched: readonly ReportLine[] } {
  const scaledPrices = prices.map((price) => ({
    price,
    quantityMilli: toMilli(price.quantity),
  }));
  const scaledLines = lines.map((line, index) => ({
    index,
    line,
    quantityMilli: toMilli(line.quantity),
  }));

  const priceGroups = new Map<string, ScaledPriceRow[]>();
  for (const scaledPrice of scaledPrices) {
    const { price } = scaledPrice;
    const key = groupKey(price.person, price.name);
    if (key === undefined) continue;
    const group = priceGroups.get(key) ?? [];
    group.push(scaledPrice);
    priceGroups.set(key, group);
  }

  const lineGroups = new Map<string, ScaledReportLine[]>();
  scaledLines.forEach((scaledLine) => {
    const { line } = scaledLine;
    const key = groupKey(line.person, line.name);
    if (key === undefined) return;
    const group = lineGroups.get(key) ?? [];
    group.push(scaledLine);
    lineGroups.set(key, group);
  });

  const matches = new Map<number, PricedReportLine>();
  for (const [key, group] of lineGroups) {
    const candidates = matchGroup(group, priceGroups.get(key) ?? []);
    if (candidates === undefined) continue;
    group.forEach(({ index, line }, groupIndex) => {
      const candidate = candidates[groupIndex].price;
      matches.set(index, {
        ...line,
        unit: candidate.unit,
        priceMinor: candidate.priceMinor,
        matchedName: candidate.name,
      });
    });
  }

  const priced: PricedReportLine[] = [];
  const unmatched: ReportLine[] = [];
  lines.forEach((line, index) => {
    const match = matches.get(index);
    if (match === undefined) {
      unmatched.push(line);
    } else {
      priced.push(match);
    }
  });

  return { priced, unmatched };
}
