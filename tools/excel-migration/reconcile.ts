import type { WorkbookRow } from './parse-workbook';

export type CardDraft = {
  readonly key: string; readonly inventoryNumber: string | null; readonly name: string;
  readonly unit: string; readonly priceMinor: number; readonly bookName: string | null;
  readonly sheet: string | null; readonly tags: readonly string[]; readonly sourceRows: readonly number[];
};
export type Placement = {
  readonly row: number; readonly cardKey: string; readonly section: string;
  readonly person: string | null; readonly quantityMilli: number | null;
};
export type ReconcileNote = {
  readonly kind: 'MISSING_NUMBER' | 'DAMAGED_NUMBER' | 'CONFLICT' | 'MISSING_QUANTITY' | 'MISSING_SHEET' | 'MULTIPLE_NUMBERS';
  readonly rows: readonly number[]; readonly detail: string;
};

const MAXIMUM_EXACT_INTEGER_IN_CELL = 1e15;
const DIGITS_ONLY = /^\d+$/;
const MINIMUM_SUSPICIOUS_LENGTH = 16;
const ZERO_TAIL = '00000';

export function isDamagedInventoryNumber(raw: string, cellWasNumeric: boolean): boolean {
  const value = raw.trim().replace(/\.$/, '');
  if (value === '') return false;
  if (cellWasNumeric && Number(value) >= MAXIMUM_EXACT_INTEGER_IN_CELL) return true;
  return DIGITS_ONLY.test(value) && value.length >= MINIMUM_SUSPICIOUS_LENGTH && value.endsWith(ZERO_TAIL);
}

function sameCard(left: WorkbookRow, right: WorkbookRow): boolean {
  return left.name.trim().toLocaleLowerCase('uk-UA') === right.name.trim().toLocaleLowerCase('uk-UA') &&
    left.unit === right.unit && left.priceMinor === right.priceMinor;
}

function conflictNotesFor(rows: readonly WorkbookRow[]): readonly ReconcileNote[] {
  const rowsByRawNumber = new Map<string, WorkbookRow[]>();
  for (const row of rows) {
    const raw = row.inventoryNumber.trim();
    if (raw === '' || raw === '?') continue;
    const groupedRows = rowsByRawNumber.get(raw) ?? [];
    groupedRows.push(row);
    rowsByRawNumber.set(raw, groupedRows);
  }

  return [...rowsByRawNumber]
    .filter(([, groupedRows]) => groupedRows.length > 1 && groupedRows.some((row) => !sameCard(groupedRows[0], row)))
    .map(([raw, groupedRows]) => ({
      kind: 'CONFLICT' as const,
      rows: groupedRows.map((row) => row.row).sort((left, right) => left - right),
      detail: `номер ${raw}: під ним назва, одиниця виміру або ціна різниться — правило партій §4.2 розводить рядки в окремі картки`,
    }))
    .sort((left, right) => left.rows[0] - right.rows[0] || left.detail.localeCompare(right.detail, 'uk-UA'));
}

function draftFrom(row: WorkbookRow, key: string, damaged: boolean): CardDraft {
  return {
    key, inventoryNumber: damaged || row.inventoryNumber === '?' ? null : row.inventoryNumber || null, name: row.name, unit: row.unit,
    priceMinor: row.priceMinor, bookName: row.bookName, sheet: row.sheet,
    tags: damaged ? [`№ з Excel: ${row.inventoryNumber.replace(/\.$/, '')}`] : [], sourceRows: [row.row],
  };
}

export function reconcileWorkbook(rows: readonly WorkbookRow[]): {
  readonly cards: readonly CardDraft[]; readonly placements: readonly Placement[]; readonly notes: readonly ReconcileNote[];
} {
  const cards: CardDraft[] = []; const placements: Placement[] = []; const notes: ReconcileNote[] = [];
  const byNumber = new Map<string, CardDraft[]>();
  for (const row of rows) {
    const raw = row.inventoryNumber.trim();
    const damaged = isDamagedInventoryNumber(raw, row.inventoryNumberWasNumeric || /e[+-]?\d+/i.test(raw));
    const usable = raw !== '' && raw !== '?' && !damaged;
    if (raw === '' || raw === '?') notes.push({ kind: 'MISSING_NUMBER', rows: [row.row], detail: `«${row.name}» — номера немає, картка дістане GEN-INV` });
    if (damaged) notes.push({ kind: 'DAMAGED_NUMBER', rows: [row.row], detail: `«${row.name}» — номер «${raw}» зруйнований Excel, картка дістане GEN-INV` });
    if (raw.includes(',')) notes.push({ kind: 'MULTIPLE_NUMBERS', rows: [row.row], detail: `«${row.name}» — у комірці кілька номерів: ${raw}` });
    if (row.quantityMilli === null) notes.push({ kind: 'MISSING_QUANTITY', rows: [row.row], detail: `«${row.name}» — кількості немає в джерелі, картка буде з нульовим залишком` });
    if (row.sheet === null && row.bookName !== null) notes.push({ kind: 'MISSING_SHEET', rows: [row.row], detail: `«${row.name}» — книга ${row.bookName} без аркуша` });
    const candidates = usable ? (byNumber.get(raw) ?? []) : [];
    const existingIndex = candidates.findIndex((candidate) => {
      const head = rows.find((item) => item.row === candidate.sourceRows[0]);
      return head !== undefined && sameCard(head, row);
    });
    const existing = existingIndex >= 0 ? candidates[existingIndex] : undefined;
    if (existing === undefined && candidates.length === 0) {
      const card = draftFrom(row, `card-${cards.length + 1}`, damaged); cards.push(card);
      if (usable) byNumber.set(raw, [card]);
      placements.push({ row: row.row, cardKey: card.key, section: row.section, person: row.person, quantityMilli: row.quantityMilli });
      continue;
    }
    if (existing !== undefined) {
      const merged: CardDraft = { ...existing, sourceRows: [...existing.sourceRows, row.row] };
      cards[cards.indexOf(existing)] = merged; candidates[existingIndex] = merged; byNumber.set(raw, candidates);
      placements.push({ row: row.row, cardKey: merged.key, section: row.section, person: row.person, quantityMilli: row.quantityMilli });
      continue;
    }
    const split: CardDraft = { ...draftFrom(row, `card-${cards.length + 1}`, damaged), inventoryNumber: null, tags: [`№ з Excel: ${raw}`] };
    cards.push(split); candidates.push(split); byNumber.set(raw, candidates);
    placements.push({ row: row.row, cardKey: split.key, section: row.section, person: row.person, quantityMilli: row.quantityMilli });
  }
  notes.push(...conflictNotesFor(rows));
  return { cards, placements, notes };
}

const GENERATED_NUMBER_WIDTH = 4;
export function assignGeneratedNumbers(cards: readonly CardDraft[], prefix = 'GEN-INV'): readonly CardDraft[] {
  let sequence = 0;
  return cards.map((card) => {
    if (card.inventoryNumber !== null) return card;
    sequence += 1;
    return { ...card, inventoryNumber: `${prefix}-${String(sequence).padStart(GENERATED_NUMBER_WIDTH, '0')}` };
  });
}
