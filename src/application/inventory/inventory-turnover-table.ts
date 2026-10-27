import type {
  InventoryTurnoverDto,
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../shared/inventory/contract';
import type { SpreadsheetCell, SpreadsheetRow, SpreadsheetTable } from '../export/spreadsheet';

const columns: SpreadsheetTable['columns'] = [
  { title: '№ п/п', width: 6 },
  { title: 'Найменування', width: 32 },
  { title: 'Номенклатурний номер', width: 18 },
  { title: 'Інвентарний номер', width: 18 },
  { title: 'Одиниця', width: 10 },
  { title: 'Ціна за одиницю', width: 14 },
  { title: 'Місце зберігання', width: 24 },
  { title: 'Відповідальна особа', width: 24 },
  { title: 'Залишок на початок: кількість', width: 16 },
  { title: 'Залишок на початок: сума', width: 16 },
  { title: 'Надійшло: кількість', width: 14 },
  { title: 'Надійшло: сума', width: 14 },
  { title: 'Вибуло: кількість', width: 14 },
  { title: 'Вибуло: сума', width: 14 },
  { title: 'Залишок на кінець: кількість', width: 16 },
  { title: 'Залишок на кінець: сума', width: 16 },
  { title: 'Примітка', width: 28 },
];

const contradictionNote = 'Суперечливі дати операцій';
const unassignedPersonLabel = 'Не закріплено';

const text = (value: string): SpreadsheetCell => ({ kind: 'TEXT', value });
const money = (minor: number): SpreadsheetCell => ({ kind: 'MONEY', minor });
const quantity = (milli: number): SpreadsheetCell => ({ kind: 'QUANTITY', milli });
const optionalMoney = (minor: number | null): SpreadsheetCell =>
  minor === null ? text('—') : money(minor);

function figureCells(figures: InventoryTurnoverFiguresDto): SpreadsheetCell[] {
  return [
    quantity(figures.openingMilli),
    optionalMoney(figures.openingValueMinor),
    quantity(figures.receivedMilli),
    money(figures.receivedValueMinor),
    quantity(figures.issuedMilli),
    money(figures.issuedValueMinor),
    quantity(figures.closingMilli),
    optionalMoney(figures.closingValueMinor),
  ];
}

function itemCells(item: InventoryTurnoverItemDto, position: number): SpreadsheetCell[] {
  return [
    text(String(position)),
    text(item.name),
    text(item.nomenclatureNumber),
    text(item.inventoryNumber ?? ''),
    text(item.unit),
    money(item.unitPriceMinor),
  ];
}

function holderCells(holder: InventoryTurnoverHolderDto): SpreadsheetCell[] {
  return [text(holder.locationName), text(holder.personName ?? unassignedPersonLabel)];
}

const noteCell = (contradictory: boolean): SpreadsheetCell =>
  text(contradictory ? contradictionNote : '');

/**
 * The turnover table: a card standing on one holder is one row, a card on several holders is a
 * position row with its subtotal and one row per holder below it; the last row counts positions
 * and totals the four money columns. Quantity is never summed across cards (§8.1). A balance the
 * statement did not value shows «—» and the contradiction note; the totals count it as zero.
 */
export function buildTurnoverTable(input: {
  readonly statement: InventoryTurnoverDto;
  readonly heading: readonly string[];
}): SpreadsheetTable {
  const rows: SpreadsheetRow[] = [];
  input.statement.items.forEach((item, index) => {
    const position = index + 1;
    const [only] = item.holders;
    if (item.holders.length === 1 && only !== undefined) {
      rows.push({
        cells: [
          ...itemCells(item, position),
          ...holderCells(only),
          ...figureCells(only),
          noteCell(only.hasContradiction),
        ],
      });
      return;
    }
    rows.push({
      role: 'GROUP',
      cells: [
        ...itemCells(item, position),
        text(''),
        text(''),
        ...figureCells(item.figures),
        noteCell(item.hasContradiction),
      ],
    });
    for (const holder of item.holders) {
      rows.push({
        cells: [
          text(''),
          text(''),
          text(''),
          text(''),
          text(''),
          text(''),
          ...holderCells(holder),
          ...figureCells(holder),
          noteCell(holder.hasContradiction),
        ],
      });
    }
  });
  const totals = input.statement.totals;
  rows.push({
    role: 'TOTAL',
    cells: [
      text(''),
      text(`Разом: ${totals.positionCount} поз.`),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      money(totals.openingValueMinor),
      text(''),
      money(totals.receivedValueMinor),
      text(''),
      money(totals.issuedValueMinor),
      text(''),
      money(totals.closingValueMinor),
      text(''),
    ],
  });
  return {
    sheetName: 'Оборотна відомість',
    heading: input.heading,
    columns,
    rows,
  };
}
