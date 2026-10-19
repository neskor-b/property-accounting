import { formatDate } from '../../../renderer/lib/format-date';
import { formatQuantityNumber } from '../../../renderer/lib/format-quantity';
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
import {
  emptyCell,
  isOperationValue,
  type GenerationCell,
  type GenerationFormValues,
  type GenerationRow,
} from './generation-form-schema';
import {
  fieldAttributeIdAt,
  fieldCaseAt,
  fieldKindAt,
  inventoryValue,
  isInventoryKind,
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
export const holderSideLabels: Readonly<
  Record<MovementPrimitive, Readonly<Partial<Record<HolderSideDto, string>>>>
> = {
  INCOMING: { DESTINATION: 'Надходить до' },
  TRANSFER: { SOURCE: 'Звідки', DESTINATION: 'Куди' },
  OUTGOING: { SOURCE: 'Вибуває з' },
  COMMISSION: { SOURCE: 'Тримач' },
  DECOMMISSION: { SOURCE: 'Тримач' },
};

export const dateSourceLabels: Readonly<Record<DateSourceDto, string>> = {
  OPERATION_DATE: 'Дата операції',
  DOCUMENT_DATE: 'Дата документа',
};

const operationStateLabels: Readonly<Record<AutofillOperationDto['state'], string>> = {
  DRAFT: 'Чернетка',
  POSTED: 'Проведена',
};

/** «Видача в підрозділ · 12.10.2026 · Проведена — доступно для заповнення: 5 з 6» (specification
 * §8.8 «Подання автозаповнення»); the reachable count is the targets filled or offering a choice. */
export function operationOptionLabel(operation: AutofillOperationDto): string {
  const { filled, choose, total } = operation.coverage;
  return `${operation.operationTypeName} · ${formatDate(operation.operationDate)} · ${operationStateLabels[operation.state]} — доступно для заповнення: ${filled + choose} з ${total}`;
}

/** «Звідки: Петренко П. П. · Склад №2» for a role, «Куди: 1 рота» for a location field. */
export function holderOptionLabel(input: {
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

export const missingExplanations: Readonly<
  Record<'ROLE' | 'LOCATION' | 'INVENTORY' | 'LIST', string>
> = {
  ROLE: 'В операції не вказано відповідальну особу.',
  LOCATION: 'В операції не вказано місце зберігання.',
  INVENTORY: 'В операції не вказано майно.',
  LIST: 'В операції немає майна.',
};

/** Whether an operation line gives this kind a text: inventory card columns and the line quantity. */
function fillsFromOperationLine(kind: TemplateFieldKind): boolean {
  return isInventoryKind(kind) || kind === 'OPERATION_QUANTITY';
}

/** What one operation line puts into a column of the kind; `null` for a kind a line does not fill. */
export function lineValue(line: AutofillLineDto, kind: TemplateFieldKind): string | null {
  if (kind === 'OPERATION_QUANTITY') return formatQuantityNumber(line.quantityMilli);
  return isInventoryKind(kind) ? inventoryValue(line.item, kind) : null;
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
  if (row.fromOperation && !cleared.cells.some(isFilled)) return null;
  return { cells: [...cleared.cells], rolePicks: cleared.rolePicks, fromOperation: false };
}

/** A row for every operation line, in the operation's order; a card in several lines gives several rows. */
export function rowsOfOperation(input: {
  kinds: readonly TemplateFieldKind[];
  lines: readonly AutofillLineDto[];
}): readonly GenerationRow[] {
  return input.lines.map((line) => ({
    cells: input.kinds.map((kind) => {
      const value = lineValue(line, kind);
      return value === null ? emptyCell() : operationCell(value);
    }),
    rolePicks: { inventory: line.item.id },
    fromOperation: true,
  }));
}

const rowsOfOperationForms = { one: 'рядка', few: 'рядків', many: 'рядків', other: 'рядка' };

/** ['Рядків з операції: 24', 'У 3 рядків не заповнено «Категорія»'] — rows with fromOperation, inventory columns only. */
export function operationRowsNotice(input: {
  columns: readonly string[];
  kinds: readonly TemplateFieldKind[];
  rows: readonly GenerationRow[];
}): readonly string[] {
  const rows = input.rows.filter((row) => row.fromOperation);
  if (rows.length === 0) return [];
  const gaps = input.columns.flatMap((column, index) => {
    if (!isInventoryKind(input.kinds[index])) return [];
    const empty = rows.filter((row) => (row.cells[index]?.value ?? '').trim() === '').length;
    return empty === 0
      ? []
      : [`У ${formatUkrainianCount(empty, rowsOfOperationForms)} не заповнено «${column}»`];
  });
  return [`Рядків з операції: ${rows.length}`, ...gaps];
}

/** A field outside lists that a target fills, with what decides its text. */
export type TargetCell = {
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
  const { fieldKinds, fieldCases } = input.settings;
  return input.form.fields.flatMap((name, index) => {
    const address = { list: null, name };
    const kind = fieldKindAt(fieldKinds, address);
    if (!input.includes(name, kind)) return [];
    return [
      {
        index,
        path: `fields.${index}` as const,
        kind,
        attributeId: fieldAttributeIdAt(fieldKinds, address),
        grammaticalCase: fieldCaseAt(fieldCases, address),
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

/** How far a target is filled by the current form values; computed, never stored. */
export function targetFill(target: OperationTarget, values: GenerationFormValues): TargetFill {
  if (target.kind === 'LIST') {
    const rows = values.lists[target.listIndex]?.rows ?? [];
    if (rows.some((row) => row.fromOperation)) return { origin: 'OPERATION', emptyPaths: [] };
    const typed = rows.some((row) => row.cells.some(isFilled));
    return { origin: typed ? 'MANUAL' : 'NONE', emptyPaths: [] };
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
