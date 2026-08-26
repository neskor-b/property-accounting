import type { OperationJournalRequest } from '../../../shared/schemas';
import type { OperationSearchParams } from './operation-search-params';

export const operationsPageSize = 20;

/**
 * Типізоване дзеркало полів фільтра з маршруту. Незаданий id — `null`, а не
 * `undefined`, щоб контрольований `Select` завжди мав визначене значення;
 * незадана дата — `''`, як того потребує `DatePicker.RangePicker`.
 */
export type OperationFilterValues = {
  readonly operationTypeId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly state: 'DRAFT' | 'POSTED' | null;
  readonly editedOnly: boolean;
};

export type OperationFilterPatch = Pick<
  OperationSearchParams,
  'operationTypeId' | 'dateFrom' | 'dateTo' | 'state' | 'editedOnly'
>;

export type OperationFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** `undefined` означає «назва ще невідома» — чіпа не буде, замість сирого id. */
export type OperationFilterChipNames = {
  readonly operationTypeName: (operationTypeId: string) => string | undefined;
};

const stateLabels = {
  DRAFT: 'Чернетки',
  POSTED: 'Проведені',
} as const satisfies Record<NonNullable<OperationFilterValues['state']>, string>;

export function operationFiltersFromParams(
  params: OperationSearchParams,
): OperationFilterValues {
  return {
    operationTypeId: params.operationTypeId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    state: params.state ?? null,
    editedOnly: params.editedOnly === true,
  };
}

/** Розріджений запит: незаданий фільтр не їде на межу як `''` чи `null`. */
export function operationJournalRequestFrom(
  params: OperationSearchParams,
  offset: number,
): OperationJournalRequest {
  return {
    ...(params.operationTypeId ? { operationTypeId: params.operationTypeId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.editedOnly ? { editedOnly: true } : {}),
    // Відсутній стан у маршруті означає «усі» — єдине місце, де цей дефолт живе.
    state: params.state ?? 'ALL',
    limit: operationsPageSize,
    offset,
  };
}

function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/** Перетворює чернетку шухляди на патч, який одна навігація вливає в маршрут. */
export function operationFilterPatch(draft: OperationFilterValues): OperationFilterPatch {
  return {
    operationTypeId: normalizedFilterValue(draft.operationTypeId),
    dateFrom: normalizedFilterValue(draft.dateFrom),
    dateTo: normalizedFilterValue(draft.dateTo),
    state: draft.state ?? undefined,
    editedOnly: draft.editedOnly ? true : undefined,
  };
}

function toDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

/** По чіпу на застосований фільтр, у сталому порядку. */
export function operationFilterChips(
  filters: OperationFilterValues,
  names: OperationFilterChipNames,
): readonly OperationFilterChip[] {
  const chips: OperationFilterChip[] = [];

  if (filters.operationTypeId !== null) {
    const name = names.operationTypeName(filters.operationTypeId);
    if (name !== undefined) {
      chips.push({ key: 'operationTypeId', label: `Тип: ${name}` });
    }
  }

  if (filters.state !== null) {
    chips.push({ key: 'state', label: `Стан: ${stateLabels[filters.state]}` });
  }

  if (filters.dateFrom !== '' || filters.dateTo !== '') {
    const from = filters.dateFrom === '' ? '…' : toDisplayDate(filters.dateFrom);
    const to = filters.dateTo === '' ? '…' : toDisplayDate(filters.dateTo);
    chips.push({ key: 'dateRange', label: `Дата: ${from} – ${to}` });
  }

  if (filters.editedOnly) {
    chips.push({ key: 'editedOnly', label: 'Лише редаговані' });
  }

  return chips;
}
