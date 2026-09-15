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

function compareCandidates(left: PriceRow, right: PriceRow): number {
  return (
    left.name.localeCompare(right.name, 'uk-UA') ||
    left.unit.localeCompare(right.unit, 'uk-UA') ||
    left.priceMinor - right.priceMinor ||
    left.quantity - right.quantity
  );
}

function deterministicCandidate(candidates: readonly PriceRow[]): PriceRow {
  return [...candidates].sort(compareCandidates)[0];
}

function groupKey(person: string, name: string): string | undefined {
  const foldedPerson = fold(person);
  const foldedName = fold(name);
  if (foldedPerson === '' || foldedName === '') return undefined;
  return `${foldedPerson}\u0000${foldedName}`;
}

function matchGroup(lines: readonly ReportLine[], candidates: readonly PriceRow[]): readonly PriceRow[] | undefined {
  if (candidates.length === 0) return undefined;
  const reportQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
  const priceQuantity = candidates.reduce((sum, candidate) => sum + candidate.quantity, 0);
  if (candidates.every((candidate) => sameOutcome(candidates[0], candidate))) {
    if (priceQuantity !== reportQuantity) return undefined;
    const outcome = deterministicCandidate(candidates);
    return lines.map(() => outcome);
  }

  if (candidates.length !== lines.length) return undefined;
  const remaining = [...candidates].sort(compareCandidates);
  const matched: PriceRow[] = [];
  for (const line of lines) {
    const candidateIndex = remaining.findIndex((candidate) => candidate.quantity === line.quantity);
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
  const priceGroups = new Map<string, PriceRow[]>();
  for (const price of prices) {
    const key = groupKey(price.person, price.name);
    if (key === undefined) continue;
    const group = priceGroups.get(key) ?? [];
    group.push(price);
    priceGroups.set(key, group);
  }

  const lineGroups = new Map<string, { readonly index: number; readonly line: ReportLine }[]>();
  lines.forEach((line, index) => {
    const key = groupKey(line.person, line.name);
    if (key === undefined) return;
    const group = lineGroups.get(key) ?? [];
    group.push({ index, line });
    lineGroups.set(key, group);
  });

  const matches = new Map<number, PricedReportLine>();
  for (const [key, group] of lineGroups) {
    const candidates = matchGroup(group.map(({ line }) => line), priceGroups.get(key) ?? []);
    if (candidates === undefined) continue;
    group.forEach(({ index, line }, groupIndex) => {
      const candidate = candidates[groupIndex];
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
