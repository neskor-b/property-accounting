import type { CardDraft, ReconcileNote } from './reconcile';
import type { ReportLine } from './parse-report';

export type SectionTotal = {
  readonly section: string;
  readonly quantityMilli: number;
  readonly valueMinor: number;
};

const HEADINGS: Readonly<Record<ReconcileNote['kind'], string>> = {
  CONFLICT: 'Конфлікти зведення',
  MISSING_NUMBER: 'Номери, яких немає',
  DAMAGED_NUMBER: 'Номери, зруйновані Excel',
  MULTIPLE_NUMBERS: 'Кілька номерів в одній комірці',
  MISSING_QUANTITY: 'Рядки без кількості',
  MISSING_SHEET: 'Книга без аркуша',
};

const ORDER: readonly ReconcileNote['kind'][] = [
  'CONFLICT',
  'DAMAGED_NUMBER',
  'MISSING_NUMBER',
  'MULTIPLE_NUMBERS',
  'MISSING_QUANTITY',
  'MISSING_SHEET',
];

/** Format integer hundredths without going through floating point arithmetic. */
function hryvnia(valueMinor: number): string {
  const value = BigInt(valueMinor);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = (absolute / 100n).toString();
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return `${negative ? '-' : ''}${grouped},${fraction}`;
}

export function renderMigrationReport(input: {
  readonly notes: readonly ReconcileNote[];
  readonly cards: readonly CardDraft[];
  readonly unmatchedReportLines: readonly ReportLine[];
  readonly totals: readonly SectionTotal[];
}): string {
  const lines: string[] = ['# Звіт міграції', ''];

  if (input.notes.length === 0 && input.unmatchedReportLines.length === 0) {
    lines.push('Розбіжностей не знайдено.', '');
  }

  for (const kind of ORDER) {
    const group = input.notes.filter((note) => note.kind === kind);
    if (group.length === 0) continue;
    lines.push(`## ${HEADINGS[kind]} (${group.length})`, '');
    for (const note of group) {
      lines.push(`- р. ${note.rows.join(', ')} — ${note.detail}`);
    }
    lines.push('');
  }

  if (input.unmatchedReportLines.length > 0) {
    lines.push(`## Позиції рапорту без ціни (${input.unmatchedReportLines.length})`, '');
    for (const line of input.unmatchedReportLines) {
      lines.push(`- «${line.name}», ${line.quantity} — ${line.person}`);
    }
    lines.push('');
  }

  const generated = input.cards.filter((card) => card.inventoryNumber?.startsWith('GEN-INV')).length;
  lines.push(
    '## Підсумок',
    '',
    `- карток: ${input.cards.length}`,
    `- із них із номером GEN-INV: ${generated}`,
    '',
  );

  if (input.totals.length > 0) {
    lines.push('## Звірка за підрозділами', '', '| підрозділ | к-ть (×1000) | вартість, грн |', '|---|---|---|');
    for (const total of input.totals) {
      lines.push(`| ${total.section} | ${total.quantityMilli} | ${hryvnia(total.valueMinor)} |`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
