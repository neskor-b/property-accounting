import { formatDate, formatDateTime } from '../../../renderer/lib/format-date';
import { formatQuantity, formatQuantityNumber } from '../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../renderer/lib/format-ukrainian-count';
import type {
  AutofillHolderDto,
  AutofillLineDto,
  AutofillOperationDto,
  DateSourceDto,
  DocumentTemplateDetailsDto,
  GenerationSourceRequest,
  GrammaticalCase,
  HolderSideDto,
  TemplateFieldKind,
  TemplateFormDto,
} from '../../../shared/document-templates/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { inventoryShareChoiceKey } from '../../inventory';
import {
  emptyCell,
  emptyRolePicks,
  isBlankRow,
  fieldCellPath,
  isOperationValue,
  type GenerationCell,
  type GenerationFormValues,
  type GenerationRow,
} from './generation-form-schema';
import {
  fieldInflectionAt,
  fieldKindAt,
  inventoryValue,
  isInventoryKind,
  isShareServiceKind,
} from './template-field-kinds';
import { fillSlotKeyOf } from './template-roles';

/**
 * Filling the generation form from an operation (specification §8.8 «Заповнення з операції»): which
 * cells each target of the resolved operation fills, the texts an operation gives them, how far a
 * target is filled now, and the generation source a form sends. Pure: the form's hook does the writes.
 */

export type TemplateSettings = Pick<
  DocumentTemplateDetailsDto,
  'fieldKinds' | 'fieldCases' | 'roles' | 'fieldRoles'
>;

export type AutofillTargetKey =
  `role:${string}` | `location:${string}` | `date:${string}` | 'inventory' | `list:${string}`;

/** The sides an operation's mechanism has, named as the operation wizard names them. */
const holderSideLabels: Readonly<
  Record<MovementPrimitive, Readonly<Partial<Record<HolderSideDto, string>>>>
> = {
  INCOMING: { DESTINATION: 'Надходить до' },
  TRANSFER: { SOURCE: 'Звідки', DESTINATION: 'Куди' },
  OUTGOING: { SOURCE: 'Вибуває з' },
  COMMISSION: { SOURCE: 'Тримач' },
  DECOMMISSION: { SOURCE: 'Тримач' },
};

const dateSourceLabels: Readonly<Record<DateSourceDto, string>> = {
  OPERATION_DATE: 'Дата операції',
  DOCUMENT_DATE: 'Дата документа',
};

const operationStateLabels: Readonly<Record<AutofillOperationDto['state'], string>> = {
  DRAFT: 'Чернетка',
  POSTED: 'Проведена',
};

/** «Видача в підрозділ · 12.10.2026 · Проведена — доступно для заповнення: 5 з 6» (specification
 * §8.8 «Подання автозаповнення»); the reachable count is the targets filled or offering a choice. */
function operationOptionLabel(operation: AutofillOperationDto): string {
  const { filled, choose, total } = operation.coverage;
  return `${operation.operationTypeName} · ${formatDate(operation.operationDate)} · ${operationStateLabels[operation.state]} — доступно для заповнення: ${filled + choose} з ${total}`;
}

/**
 * The label of every operation in the source choice, by operation id. Operations with the same
 * type, date and state also name their sides and their creation time, so no two options read the
 * same; internal ids are never shown.
 */
export function operationOptionLabels(
  operations: readonly AutofillOperationDto[],
): ReadonlyMap<string, string> {
  const lookAlike = (operation: AutofillOperationDto) =>
    `${operation.operationTypeId}|${operation.operationDate}|${operation.state}`;
  const counts = new Map<string, number>();
  for (const operation of operations)
    counts.set(lookAlike(operation), (counts.get(lookAlike(operation)) ?? 0) + 1);
  return new Map(
    operations.map((operation) => {
      const label = operationOptionLabel(operation);
      if ((counts.get(lookAlike(operation)) ?? 0) < 2) return [operation.id, label];
      const sides = operation.holders
        .map((holder) =>
          holderOptionLabel({ primitive: operation.primitive, holder, withPerson: true }),
        )
        .join('; ');
      const created = `створено ${formatDateTime(operation.createdAt)}`;
      return [operation.id, [label, sides, created].filter((part) => part !== '').join(' · ')];
    }),
  );
}

/** «Звідки: Петренко П. П. · Склад №2» for a role, «Куди: 1 рота» for a location field. */
function holderOptionLabel(input: {
  primitive: MovementPrimitive;
  holder: AutofillHolderDto;
  withPerson: boolean;
}): string {
  const { holder } = input;
  const side = holderSideLabels[input.primitive][holder.side] ?? holder.side;
  return input.withPerson && holder.person !== null
    ? `${side}: ${holder.person.name} · ${holder.locationName}`
    : `${side}: ${holder.locationName}`;
}

/** Why a target the operation cannot fill stays empty: a neutral hint, not an error. */
export const missingExplanations: Readonly<Record<OperationTarget['kind'], string>> = {
  ROLE: 'В операції не вказано відповідальну особу.',
  LOCATION: 'В операції не вказано місце зберігання.',
  DATE: 'В операції не вказано дату.',
  INVENTORY: 'В операції не вказано майно.',
  LIST: 'В операції немає майна.',
};

const targetQuestions: Readonly<Record<OperationTarget['kind'], (label: string) => string>> = {
  ROLE: (label) => `${label} — чия особа?`,
  LOCATION: (label) => `${label} — яке місце підставити?`,
  DATE: (label) => `${label} — яку дату підставити?`,
  INVENTORY: () => 'Майно — який рядок операції підставити?',
  LIST: (label) => label,
};

/** The visible label of a target's choice: «Здав — чия особа?», «Дата акта — яку дату підставити?». */
export function targetQuestion(target: OperationTarget): string {
  return targetQuestions[target.kind](target.label);
}

/**
 * How one option of a target reads: the side and its holder («Звідки: Петренко П. П. · Склад №2»),
 * the date source with its value even when both dates are equal, or the operation line's card; a
 * card that stands in several lines adds the line number and its quantity with the unit.
 */
export function targetOptionLabel(input: {
  target: OperationTarget;
  option: string;
  operation: AutofillOperationDto;
  documentDate: string | null;
}): string {
  const { target, option, operation } = input;
  switch (target.kind) {
    case 'ROLE':
    case 'LOCATION': {
      const holder = operation.holders.find((candidate) => candidate.side === option);
      if (holder !== undefined)
        return holderOptionLabel({
          primitive: operation.primitive,
          holder,
          withPerson: target.kind === 'ROLE',
        });
      return isHolderSide(option)
        ? (holderSideLabels[operation.primitive][option] ?? option)
        : option;
    }
    case 'DATE': {
      if (!isDateSource(option)) return option;
      const date = option === 'DOCUMENT_DATE' ? input.documentDate : operation.operationDate;
      return `${dateSourceLabels[option]} · ${date === null ? 'не вказано' : formatDate(date)}`;
    }
    case 'INVENTORY': {
      const index = operation.lines.findIndex((line) => line.lineId === option);
      if (index < 0) return 'Рядок операції недоступний';
      const { item, quantityMilli } = operation.lines[index];
      const card = `${item.name} · номенкл. № ${item.nomenclatureNumber}`;
      const repeated = operation.lines.some(
        (line, position) => position !== index && line.item.id === item.id,
      );
      const start = operation.lines[index].service.servedSince;
      return repeated
        ? `${card} · рядок ${index + 1}${start === null ? '' : ` · з ${formatDate(start)}`} · ${formatQuantity(quantityMilli, item.unit)}`
        : card;
    }
    case 'LIST':
      return target.label;
  }
}

/** Whether an operation line gives this kind a text: inventory card columns and the line quantity. */
function fillsFromOperationLine(kind: TemplateFieldKind): boolean {
  return isInventoryKind(kind) || kind === 'OPERATION_QUANTITY';
}

/** What one operation line puts into a column of the kind; `null` for a kind a line does not fill. */
export function lineValue(line: AutofillLineDto, kind: TemplateFieldKind): string | null {
  if (kind === 'OPERATION_QUANTITY') return formatQuantityNumber(line.quantityMilli);
  return isInventoryKind(kind) ? inventoryValue(line, kind) : null;
}

/**
 * What an inventory slot holds once an operation line fills it: the card id of a CARD slot, or the
 * key of the share the line concerns for a SHARE slot. The share lies with the holder the operation
 * takes from, or the one it delivers to when it only receives. `''` when the operation names no holder.
 */
export function linePick(input: {
  readonly selection: 'CARD' | 'SHARE';
  readonly line: AutofillLineDto;
  readonly holders: readonly AutofillHolderDto[];
}): string {
  const { line } = input;
  if (input.selection === 'CARD') return line.item.id;
  const holder = input.holders.find((candidate) => candidate.side === 'SOURCE') ?? input.holders[0];
  return holder === undefined
    ? ''
    : inventoryShareChoiceKey({
        inventoryItemId: line.item.id,
        locationId: holder.locationId,
        personId: holder.person?.id ?? null,
        servedSince: line.service.servedSince,
      });
}

/** A cell holding a text the operation gave it, marked so a later edit reads as «змінено вручну». */
export function operationCell(value: string): GenerationCell {
  return { value, source: { base: value, result: value, gender: null }, fromOperation: true };
}

const isFilled = (cell: GenerationCell): boolean => cell.value.trim() !== '';

/**
 * One scope (the fields outside lists, or a list row) with the operation's values cleared. A pick
 * is dropped when only untouched operation values stood behind it; a pick whose slot keeps a cell
 * edited by hand stays. `slotKeys` names the slot of each cell (`null` for none). Unchanged cells
 * keep their identity, so the caller writes only what changed.
 */
export function withoutOperationValues(input: {
  cells: readonly GenerationCell[];
  rolePicks: Readonly<Record<string, string>>;
  slotKeys: readonly (string | null)[];
}): { cells: readonly GenerationCell[]; rolePicks: Record<string, string> } {
  const cells = input.cells.map((cell) => (isOperationValue(cell) ? emptyCell() : cell));
  const marked = (scope: readonly GenerationCell[], key: string) =>
    scope.some((cell, index) => input.slotKeys[index] === key && cell.fromOperation);
  const rolePicks = Object.fromEntries(
    Object.entries(input.rolePicks).map(([key, pick]) => [
      key,
      marked(input.cells, key) && !marked(cells, key) ? '' : pick,
    ]),
  );
  return { cells, rolePicks };
}

/** Whether a list row holds anything of an operation that a change of source would clear. */
export function rowHasOperationValues(row: GenerationRow): boolean {
  return row.fromOperation || row.cells.some(isOperationValue);
}

/**
 * A list row after its operation values are cleared: `null` for an operation row nobody edited. A
 * row with hand edits stays, no longer a row of the current source.
 */
export function rowWithoutOperationValues(
  row: GenerationRow,
  slotKeys: readonly (string | null)[],
): GenerationRow | null {
  const cleared = withoutOperationValues({ cells: row.cells, rolePicks: row.rolePicks, slotKeys });
  const kept = { cells: [...cleared.cells], rolePicks: cleared.rolePicks, fromOperation: false };
  return row.fromOperation && isBlankRow(kept) ? null : kept;
}

/** A row for every operation line, in the operation's order; a card in several lines gives several rows. */
export function rowsOfOperation(input: {
  kinds: readonly TemplateFieldKind[];
  lines: readonly AutofillLineDto[];
  holders: readonly AutofillHolderDto[];
  slotKeys: readonly (string | null)[];
  /** How the list's inventory slot is picked; `null` when the list has none. */
  inventorySelection: 'CARD' | 'SHARE' | null;
}): readonly GenerationRow[] {
  return input.lines.map((line) => ({
    cells: input.kinds.map((kind) => {
      const value = lineValue(line, kind);
      return value === null ? emptyCell() : operationCell(value);
    }),
    rolePicks: {
      ...emptyRolePicks(input.slotKeys),
      ...(input.inventorySelection === null
        ? {}
        : {
            inventory: linePick({
              selection: input.inventorySelection,
              line,
              holders: input.holders,
            }),
          }),
    },
    fromOperation: true,
  }));
}

const rowsOfOperationForms = { one: 'рядка', few: 'рядків', many: 'рядків', other: 'рядка' };
const shownRowNumbers = 10;

/** What a list says about its operation rows: the count above the table, the gaps below it. */
type OperationRowsNotice = {
  /** «Рядків з операції: 24»; `null` while the list holds no row of the current source. */
  readonly count: string | null;
  /** One line per inventory column with empty cells in rows of the source, naming those rows by
   * the numbers the table shows them under. */
  readonly gaps: readonly string[];
};

/** The notice of one list: only rows of the current source count, and only inventory columns gap. */
export function operationRowsNotice(input: {
  columns: readonly string[];
  kinds: readonly TemplateFieldKind[];
  rows: readonly GenerationRow[];
}): OperationRowsNotice {
  const numbers = input.rows.flatMap((row, index) => (row.fromOperation ? [index + 1] : []));
  if (numbers.length === 0) return { count: null, gaps: [] };
  const gaps = input.columns.flatMap((column, columnIndex) => {
    // A share in storage has no start or term, so those two columns are not a gap when empty.
    if (!isInventoryKind(input.kinds[columnIndex]) || isShareServiceKind(input.kinds[columnIndex]))
      return [];
    const empty = numbers.filter(
      (number) => (input.rows[number - 1].cells[columnIndex]?.value ?? '').trim() === '',
    );
    if (empty.length === 0) return [];
    const shown = empty.slice(0, shownRowNumbers).join(', ');
    const more = empty.length > shownRowNumbers ? ', …' : '';
    const where = empty.length === 1 ? `рядок ${shown}` : `рядки ${shown}${more}`;
    return [
      `У ${formatUkrainianCount(empty.length, rowsOfOperationForms)} не заповнено «${column}» (${where})`,
    ];
  });
  return { count: `Рядків з операції: ${numbers.length}`, gaps };
}

/** A field outside lists that a target fills, with what decides its text. */
type TargetCell = {
  readonly index: number;
  readonly path: `fields.${number}`;
  readonly kind: TemplateFieldKind;
  readonly attributeId: string | null;
  readonly grammaticalCase: GrammaticalCase;
};

type Resolution<Option extends string> = {
  readonly status: 'FILLED' | 'CHOOSE' | 'MISSING';
  readonly options: readonly Option[];
  readonly chosen: Option | null;
  readonly fromSavedChoice: boolean;
};

type FieldsTarget<Kind extends string, Key extends AutofillTargetKey, Option extends string> = {
  readonly kind: Kind;
  readonly key: Key;
  readonly label: string;
  readonly resolution: Resolution<Option>;
  readonly cells: readonly TargetCell[];
};

/**
 * One block an operation fills: a participant outside lists (`slotKey` is its role id), a location
 * or a date field, the inventory card outside lists (`slotKey` 'inventory'), or a list with
 * inventory columns. `resolution` is the operation's resolver answer, not the form's current state.
 */
export type OperationTarget =
  | (FieldsTarget<'ROLE', `role:${string}`, HolderSideDto> & { readonly slotKey: string })
  | FieldsTarget<'LOCATION', `location:${string}`, HolderSideDto>
  | FieldsTarget<'DATE', `date:${string}`, DateSourceDto>
  | (FieldsTarget<'INVENTORY', 'inventory', string> & { readonly slotKey: 'inventory' })
  | {
      readonly kind: 'LIST';
      readonly key: `list:${string}`;
      readonly label: string;
      readonly listIndex: number;
      readonly resolution: Resolution<never>;
    };

function cellsOutsideLists(input: {
  form: TemplateFormDto;
  settings: TemplateSettings;
  includes: (name: string, kind: TemplateFieldKind) => boolean;
}): readonly TargetCell[] {
  const { fieldKinds } = input.settings;
  return input.form.fields.flatMap((name, index) => {
    const address = { list: null, name };
    const kind = fieldKindAt(fieldKinds, address);
    if (!input.includes(name, kind)) return [];
    return [
      {
        index,
        path: fieldCellPath(index),
        ...fieldInflectionAt(input.settings, address),
      },
    ];
  });
}

function roleCells(input: {
  form: TemplateFormDto;
  settings: TemplateSettings;
  roleId: string;
}): readonly TargetCell[] {
  const { fieldRoles, fieldKinds } = input.settings;
  return cellsOutsideLists({
    form: input.form,
    settings: input.settings,
    includes: (name) =>
      fillSlotKeyOf({ fieldRoles, fieldKinds, list: null, name }) === input.roleId,
  });
}

/** The targets of an operation in resolver order: participants, locations, dates, inventory, lists. */
export function operationTargets(input: {
  form: TemplateFormDto;
  settings: TemplateSettings;
  operation: AutofillOperationDto;
}): readonly OperationTarget[] {
  const { form, settings, operation } = input;
  const cellsWhere = (includes: (name: string, kind: TemplateFieldKind) => boolean) =>
    cellsOutsideLists({ form, settings, includes });
  return [
    ...operation.roles.map((role): OperationTarget => ({
      kind: 'ROLE',
      key: `role:${role.roleId}`,
      slotKey: role.roleId,
      label: settings.roles.find((candidate) => candidate.id === role.roleId)?.name ?? '',
      resolution: role,
      cells: roleCells({ form, settings, roleId: role.roleId }),
    })),
    ...operation.locationFields.map((field): OperationTarget => ({
      kind: 'LOCATION',
      key: `location:${field.name}`,
      label: field.name,
      resolution: field,
      cells: cellsWhere((name) => name === field.name),
    })),
    ...operation.dateFields.map((field): OperationTarget => ({
      kind: 'DATE',
      key: `date:${field.name}`,
      label: field.name,
      resolution: field,
      cells: cellsWhere((name) => name === field.name),
    })),
    ...(operation.inventory === null
      ? []
      : [
          {
            kind: 'INVENTORY',
            key: 'inventory',
            slotKey: 'inventory',
            label: 'Майно',
            resolution: operation.inventory,
            cells: cellsWhere((_name, kind) => fillsFromOperationLine(kind)),
          } satisfies OperationTarget,
        ]),
    ...operation.lists.map((list): OperationTarget => ({
      kind: 'LIST',
      key: `list:${list.list}`,
      label: list.list,
      listIndex: form.lists.findIndex((candidate) => candidate.name === list.list),
      resolution: { status: list.status, options: [], chosen: null, fromSavedChoice: false },
    })),
  ];
}

/** The cells of a slot whose pick decides them: a participant's fields, or the inventory card's
 * own columns (the line quantity is the operation's, a card pick never changes it). */
export function slotCellsOf(target: OperationTarget): readonly TargetCell[] {
  if (target.kind === 'ROLE') return target.cells;
  return target.kind === 'INVENTORY'
    ? target.cells.filter((cell) => isInventoryKind(cell.kind))
    : [];
}

/**
 * Whether a pick was made by hand: it is set and none of its slot's cells carries the operation
 * mark. The picker writes the same `source.result` as the operation does, so equal texts never prove
 * where a value came from; the mark does.
 */
export function isManualPick(
  pick: string | undefined,
  slotCells: readonly GenerationCell[],
): boolean {
  return (pick ?? '') !== '' && !slotCells.some((cell) => cell.fromOperation);
}

/** What fills a target now. An empty operation value (a person without the attribute) fills nothing. */
export type TargetFill = {
  readonly origin: 'OPERATION' | 'MANUAL' | 'NONE';
  /** The target's fields still empty, so a partly filled participant can lead to them. */
  readonly emptyPaths: readonly `fields.${number}`[];
};

/** The part of the form a target's fill depends on; `listsFromOperation` says, per list, whether
 * it holds a row of the current source. */
type TargetFillValues = Pick<GenerationFormValues, 'fields' | 'rolePicks'> & {
  readonly listsFromOperation: readonly boolean[];
};

/** How far a target is filled by the current form values; computed, never stored. */
export function targetFill(target: OperationTarget, values: TargetFillValues): TargetFill {
  if (target.kind === 'LIST') {
    const fromOperation = values.listsFromOperation[target.listIndex] ?? false;
    return { origin: fromOperation ? 'OPERATION' : 'NONE', emptyPaths: [] };
  }
  const cellAt = (cell: TargetCell): GenerationCell => values.fields[cell.index];
  const cells = target.cells.map(cellAt);
  const emptyPaths = target.cells
    .filter((cell) => !isFilled(cellAt(cell)))
    .map((cell) => cell.path);
  const pickedByHand =
    target.kind === 'ROLE' || target.kind === 'INVENTORY'
      ? isManualPick(values.rolePicks[target.slotKey], slotCellsOf(target).map(cellAt))
      : false;
  if (pickedByHand || cells.some((cell) => isFilled(cell) && !isOperationValue(cell)))
    return { origin: 'MANUAL', emptyPaths };
  return { origin: cells.some(isFilled) ? 'OPERATION' : 'NONE', emptyPaths };
}

/** Whether the form holds a text the current source did not put there: typed, kept or picked by hand. */
export function hasManualValues(values: Pick<GenerationFormValues, 'fields' | 'lists'>): boolean {
  const manual = (cell: GenerationCell) => isFilled(cell) && !isOperationValue(cell);
  return (
    values.fields.some(manual) ||
    values.lists.some((list) => list.rows.some((row) => row.cells.some(manual)))
  );
}

const isHolderSide = (option: string): option is HolderSideDto =>
  option === 'SOURCE' || option === 'DESTINATION';
const isDateSource = (option: string): option is DateSourceDto =>
  option === 'OPERATION_DATE' || option === 'DOCUMENT_DATE';

/** `null` without `autofill.operationId`; a role or field choice goes only while every cell it fills is still an operation value. */
export function toGenerationSource(input: {
  form: TemplateFormDto;
  settings: TemplateSettings;
  values: GenerationFormValues;
}): GenerationSourceRequest | null {
  const { form, settings, values } = input;
  const { operationId, choices } = values.autofill;
  if (operationId === null) return null;
  const untouched = (cells: readonly TargetCell[]): boolean =>
    cells.length > 0 && cells.every((cell) => isOperationValue(values.fields[cell.index]));
  const fieldCells = (name: string, kind: TemplateFieldKind) =>
    cellsOutsideLists({
      form,
      settings,
      includes: (candidate, candidateKind) => candidate === name && candidateKind === kind,
    });
  const roleSides: GenerationSourceRequest['roleSides'][number][] = [];
  const fieldSources: GenerationSourceRequest['fieldSources'][number][] = [];
  for (const [key, option] of Object.entries(choices)) {
    if (key.startsWith('role:') && isHolderSide(option)) {
      const roleId = key.slice('role:'.length);
      if (untouched(roleCells({ form, settings, roleId })))
        roleSides.push({ roleId, side: option });
    } else if (key.startsWith('location:') && isHolderSide(option)) {
      const field = key.slice('location:'.length);
      if (untouched(fieldCells(field, 'LOCATION'))) fieldSources.push({ field, source: option });
    } else if (key.startsWith('date:') && isDateSource(option)) {
      const field = key.slice('date:'.length);
      if (untouched(fieldCells(field, 'DATE'))) fieldSources.push({ field, source: option });
    }
  }
  return { operationId, roleSides, fieldSources };
}
