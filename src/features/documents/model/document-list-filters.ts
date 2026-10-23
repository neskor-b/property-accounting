import type { DocumentAttentionFilter } from '../../../shared/documents/contract';
import type { DocumentSearchParameters } from '../api/document-api';
import type { DocumentSearchParams } from './document-search-params';

const documentsPageSize = 20;

/**
 * Typed, UI-friendly mirror of the filter fields in `DocumentSearchParams`. An unset id filter is
 * `null` (never `undefined`) so a controlled Ant Design `Select` always has a defined value; an
 * unset date is `''` for the same reason, matching `DatePicker.RangePicker`'s controlled input.
 */
export type DocumentFilterValues = {
  readonly documentTypeId: string | null;
  readonly statusId: string | null;
  readonly registerId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly attention?: DocumentAttentionFilter;
  readonly completion: 'UNFINISHED' | 'FINAL' | null;
};

/** The subset of `DocumentSearchParams` that `documentFilterPatch` writes back to the route. */
export type DocumentFilterPatch = Pick<
  DocumentSearchParams,
  'documentTypeId' | 'statusId' | 'registerId' | 'dateFrom' | 'dateTo' | 'completion' | 'attention'
>;

export type DocumentFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** Resolves an id-based filter's display name. `undefined` means "name not known yet" (a
 * reference list still loading, or an id that no longer exists) — the chip for that filter is
 * then omitted rather than showing a raw id. */
export type DocumentFilterChipNames = {
  readonly documentTypeName: (documentTypeId: string) => string | undefined;
  readonly statusName: (statusId: string) => string | undefined;
  readonly registerName: (registerId: string) => string | undefined;
};

/** Names the same reminder category in the drawer and its removable chip. */
export const attentionLabels: Record<DocumentAttentionFilter, string> = {
  UNSIGNED: 'Без підпису',
  SIGNED_WITHOUT_POSTING: 'Підписано без проведення',
  UNFINISHED: 'Без завершального статусу',
};

const completionLabels = {
  UNFINISHED: 'Не завершено',
  FINAL: 'Завершено',
} as const satisfies Record<NonNullable<DocumentFilterValues['completion']>, string>;

/** Converts the route's raw search params into the typed filter-values shape the filters UI reads. */
export function documentFiltersFromParams(params: DocumentSearchParams): DocumentFilterValues {
  return {
    documentTypeId: params.documentTypeId ?? null,
    statusId: params.statusId ?? null,
    registerId: params.registerId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    completion: params.completion ?? null,
    attention: params.attention,
  };
}

/** Converts route search params (plus a computed page offset) into the request shape the search query sends over IPC. Sparse: an unset filter is omitted, never sent as `''`/`null`. */
export function documentSearchRequestFrom(
  params: DocumentSearchParams,
  offset: number,
): DocumentSearchParameters {
  return {
    query: params.query,
    ...(params.documentTypeId ? { documentTypeIds: [params.documentTypeId] } : {}),
    ...(params.statusId ? { statusId: params.statusId } : {}),
    ...(params.registerId ? { registerId: params.registerId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.completion ? { completion: params.completion } : {}),
    attention: params.attention,
    limit: documentsPageSize,
    offset,
  };
}

/** `''` reads as "cleared" everywhere a filter value crosses back into the route: the schema's
 * `optionalFilterText()` already normalises `''` to `undefined` on read, and a patch must not
 * write `''` back and reintroduce the inconsistency on the next round trip. */
function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/**
 * Turns the filters drawer's draft into the patch `applyFilters` merges into route `search`.
 *
 * "A status only makes sense for the type it belongs to" is a *value* rule on the draft alone, not
 * a rule about what used to be applied: `DocumentFilterDrawer`'s document-type `Select` resets
 * `statusId` to `null` in the very same `setDraft` call that changes `documentTypeId` (its
 * `onChange`), so by the time any draft reaches this function it is already self-consistent — a
 * chosen `documentTypeId` and a `statusId` never disagree about which type they belong to. The only
 * draft shape this function still has to guard against is a status with *no* type at all
 * (`documentTypeId` cleared or never set), so the check is against the type's own normalized value,
 * not a comparison against whatever was previously applied on the route.
 *
 * An earlier version of this function took the currently-applied filters as a second argument and
 * stripped `statusId` whenever the draft's type merely differed from that applied one — including
 * when the draft's own type and status were freshly picked together and already matched. That
 * silently dropped a status the user had just chosen on the very first Apply after opening the
 * drawer with no filters set, which is the primary supported filter combination (§8.4: status only
 * ever appears once a type is chosen). Comparing against a "previously applied" value was solving a
 * hypothetical the drawer's own draft never allows into existence, at the cost of breaking the real,
 * common case.
 */
export function documentFilterPatch(draft: DocumentFilterValues): DocumentFilterPatch {
  const documentTypeId = normalizedFilterValue(draft.documentTypeId);

  return {
    documentTypeId,
    statusId: documentTypeId === undefined ? undefined : normalizedFilterValue(draft.statusId),
    registerId: normalizedFilterValue(draft.registerId),
    dateFrom: normalizedFilterValue(draft.dateFrom),
    dateTo: normalizedFilterValue(draft.dateTo),
    completion: draft.completion ?? undefined,
    attention: draft.attention,
  };
}

function toDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

/** One chip per applied, non-default filter, in a fixed, stable order. A filter whose id-based name
 * is not yet known (`names` returns `undefined`) contributes no chip rather than showing a raw id. */
export function documentFilterChips(
  filters: DocumentFilterValues,
  names: DocumentFilterChipNames,
): readonly DocumentFilterChip[] {
  const chips: DocumentFilterChip[] = [];

  if (filters.documentTypeId !== null) {
    const name = names.documentTypeName(filters.documentTypeId);
    if (name !== undefined) {
      chips.push({ key: 'documentTypeId', label: `Тип: ${name}` });
    }
  }

  if (filters.statusId !== null) {
    const name = names.statusName(filters.statusId);
    if (name !== undefined) {
      chips.push({ key: 'statusId', label: `Статус: ${name}` });
    }
  }

  if (filters.registerId !== null) {
    const name = names.registerName(filters.registerId);
    if (name !== undefined) {
      chips.push({ key: 'registerId', label: `Журнал: ${name}` });
    }
  }

  if (filters.dateFrom !== '' || filters.dateTo !== '') {
    const from = filters.dateFrom === '' ? '…' : toDisplayDate(filters.dateFrom);
    const to = filters.dateTo === '' ? '…' : toDisplayDate(filters.dateTo);
    chips.push({ key: 'dateRange', label: `Дата: ${from} – ${to}` });
  }

  if (filters.completion !== null) {
    chips.push({
      key: 'completion',
      label: `Завершеність: ${completionLabels[filters.completion]}`,
    });
  }

  if (filters.attention)
    chips.push({
      key: 'attention',
      label: `Потребує завершення: ${attentionLabels[filters.attention]}`,
    });
  return chips;
}
