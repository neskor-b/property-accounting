import type { OperationJournalRequest } from '../../../shared/operations/contract';
import type { OperationSearchParams } from './operation-search-params';

export const operationsPageSize = 20;

/**
 * A typed mirror of the filter fields from the route. An unset id is `null`, not
 * `undefined`, so that a controlled `Select` always has a defined value;
 * an unset date is `''`, as `DatePicker.RangePicker` requires.
 */
export type OperationFilterValues = {
  readonly operationTypeId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly state: 'DRAFT' | 'POSTED' | null;
};

export type OperationFilterPatch = Pick<
  OperationSearchParams,
  'operationTypeId' | 'dateFrom' | 'dateTo' | 'state'
>;

export type OperationFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** `undefined` means «the name is not known yet»: there will be no chip, instead of a raw id. */
export type OperationFilterChipNames = {
  readonly operationTypeName: (operationTypeId: string) => string | undefined;
};

const stateLabels = {
  DRAFT: 'Чернетки',
  POSTED: 'Проведені',
} as const satisfies Record<NonNullable<OperationFilterValues['state']>, string>;

export function operationFiltersFromParams(params: OperationSearchParams): OperationFilterValues {
  return {
    operationTypeId: params.operationTypeId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    state: params.state ?? null,
  };
}

/** A sparse request: an unset filter does not go across the boundary as `''` or `null`. */
export function operationJournalRequestFrom(
  params: OperationSearchParams,
  offset: number,
): OperationJournalRequest {
  return {
    ...(params.operationTypeId ? { operationTypeId: params.operationTypeId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    // A missing state in the route means «all»: the only place where this default lives.
    state: params.state ?? 'ALL',
    limit: operationsPageSize,
    offset,
  };
}

function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/** Turns the drawer draft into a patch that one navigation merges into the route. */
export function operationFilterPatch(draft: OperationFilterValues): OperationFilterPatch {
  return {
    operationTypeId: normalizedFilterValue(draft.operationTypeId),
    dateFrom: normalizedFilterValue(draft.dateFrom),
    dateTo: normalizedFilterValue(draft.dateTo),
    state: draft.state ?? undefined,
  };
}

function toDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

/** One chip per applied filter, in a stable order. */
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

  return chips;
}
