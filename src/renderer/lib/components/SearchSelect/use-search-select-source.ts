import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useDebouncedCallback } from '../../hooks';

// The user expects results for the completed word, not a request on every keystroke.
const searchDebounceMilliseconds = 300;
// Ant Design's list shows about eight rows, so twenty means just beyond the visible list rather
// than an attempt to page through the whole catalog.
const defaultPageSize = 20;

export type SearchSelectOption = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  // The closed field shows this instead of `label` when an option reads only within its group
  // ("на зберіганні — 5 шт." under a card) and would be ambiguous on its own.
  readonly selectedLabel?: string;
  // The closed field draws this instead of the text, when the owning feature needs more than
  // text there (a state mark next to the record's name).
  readonly selectedContent?: ReactNode;
  // What the open list draws instead of `label`, when the owning feature needs more than one line
  // of text. `label` stays the option's name for search, the closed field and assistive tech.
  readonly content?: ReactNode;
};

// One record that offers several choices: its label heads the group and is not selectable itself.
export type SearchSelectOptionGroup = {
  readonly key: string;
  readonly label: string;
  // The group heading drawn by the owning feature; `label` stays its accessible name.
  readonly content?: ReactNode;
  readonly options: readonly SearchSelectOption[];
};

// A record of a page becomes either one option or one group of them.
export type SearchSelectEntry = SearchSelectOption | SearchSelectOptionGroup;

export function isSearchSelectOptionGroup(
  entry: SearchSelectEntry,
): entry is SearchSelectOptionGroup {
  return 'options' in entry;
}

export function selectableSearchSelectOptions(
  entries: readonly SearchSelectEntry[],
): readonly SearchSelectOption[] {
  return entries.flatMap((entry) => (isSearchSelectOptionGroup(entry) ? entry.options : [entry]));
}

export type SearchSelectPage<Item> = {
  readonly items: readonly Item[];
  readonly total: number;
  // Most sources advance by the number of visible items. A source that removes a locally
  // excluded record may retain its server cursor here so the next request neither repeats a row
  // nor gets stuck on an empty page; `null` then says the server has nothing after this page.
  readonly nextOffset?: number | null;
};

export type SearchSelectPageRequest = {
  readonly query: string;
  readonly limit: number;
  readonly offset: number;
};

export type SearchSelectSelection<Item> =
  | {
      readonly kind: 'query';
      // Every active entity query keeps the key supplied by its owning feature. The shared source
      // never invents a cache identity for a document, inventory card, or other domain record.
      readonly queryKey: readonly unknown[];
      readonly fetchSelected: (id: string) => Promise<Item | null>;
    }
  | {
      readonly kind: 'provided';
      // A parent may already resolve every selected record in one batch. Carry both the option
      // and that batch's failure so suppressing a per-field query never suppresses feedback.
      readonly option: SearchSelectOption | null;
      readonly error: Error | null;
    };

export type SearchSelectSourceConfig<Item> = {
  // The feature's own key: this module knows no entity and invalidates nothing.
  readonly optionsQueryKey: readonly unknown[];
  readonly selection: SearchSelectSelection<Item>;
  readonly fetchPage: (request: SearchSelectPageRequest) => Promise<SearchSelectPage<Item>>;
  readonly toOption: (item: Item) => SearchSelectEntry;
  // '' means nothing is selected — the sentinel already used by every form in the project.
  readonly selectedValue: string;
  readonly pageSize?: number;
};

export type SearchSelectSource = {
  readonly options: readonly SearchSelectEntry[];
  // Count only records loaded from result pages — a group is one record. `options` may
  // additionally retain one selected record that lies outside the current result set.
  readonly loadedResultCount: number;
  // The selected record kept in `options` only so the closed field can name it: it lies outside
  // the loaded result set, and the open list does not offer it as a result.
  readonly retainedOption: SearchSelectOption | null;
  readonly total: number;
  readonly hasNextPage: boolean;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly errorMessage: string | null;
  readonly isFetchingNextPage: boolean;
  // An empty catalog is distinct from an empty search result; §8.7 requires naming the former
  // when the field appears.
  readonly isEmptyCatalog: boolean;
  readonly setQuery: (text: string) => void;
  readonly loadMore: () => void;
  readonly reset: () => void;
};

export function searchSelectErrorMessage(
  pageError: Error | null,
  selectedError: Error | null,
): string | null {
  return pageError?.message ?? selectedError?.message ?? null;
}

export function resolveSearchSelectSelection<Item>(
  selection: SearchSelectSelection<Item>,
  queriedItem: Item | null,
  queriedError: Error | null,
  toOption: (item: Item) => SearchSelectEntry,
): { readonly option: SearchSelectOption | null; readonly error: Error | null } {
  if (selection.kind === 'provided') {
    return { option: selection.option, error: selection.error };
  }
  const queriedEntry = queriedItem ? toOption(queriedItem) : null;
  return {
    // A grouped record is retained only through `provided`: a single fetched item cannot say
    // which of its group's options is the selected one.
    option: queriedEntry !== null && !isSearchSelectOptionGroup(queriedEntry) ? queriedEntry : null,
    error: queriedError,
  };
}

export function searchSelectOptionState(
  loadedOptions: readonly SearchSelectEntry[],
  selectedValue: string,
  resolvedSelectedOption: SearchSelectOption | null,
): Pick<SearchSelectSource, 'options' | 'loadedResultCount'> {
  const isSelectedLoaded =
    selectedValue === '' ||
    selectableSearchSelectOptions(loadedOptions).some((option) => option.value === selectedValue);
  const selectedOption = isSelectedLoaded ? null : resolvedSelectedOption;
  return {
    options: selectedOption ? [selectedOption, ...loadedOptions] : loadedOptions,
    loadedResultCount: loadedOptions.length,
  };
}

/** The next page's offset, or `undefined` when there is none: the page's own `nextOffset` when it
 * sets one (`null` ends the pages), otherwise the count of items loaded so far. */
export function nextSearchSelectPageOffset<Item>(
  lastPage: SearchSelectPage<Item>,
  loadedPages: SearchSelectPage<Item>[],
): number | undefined {
  if (lastPage.nextOffset !== undefined) {
    return lastPage.nextOffset ?? undefined;
  }
  const loadedCount = loadedPages.reduce((count, page) => count + page.items.length, 0);
  return loadedCount < lastPage.total ? loadedCount : undefined;
}

/**
 * Data for one `SearchSelect`: server search debounced by 300 ms, pages loaded on `loadMore`, and
 * the selected record's label even when it lies outside the loaded pages. `reset` clears the
 * search and invalidates (never removes) the feature's queries under `optionsQueryKey`.
 */
export function useSearchSelectSource<Item>(
  config: SearchSelectSourceConfig<Item>,
): SearchSelectSource {
  const pageSize = config.pageSize ?? defaultPageSize;
  const queryClient = useQueryClient();
  const [enteredQuery, setEnteredQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  useDebouncedCallback(() => setAppliedQuery(enteredQuery), searchDebounceMilliseconds, [
    enteredQuery,
  ]);

  const reset = () => {
    setEnteredQuery('');
    setAppliedQuery('');
    // Invalidate, never remove: the field's own observer (and every other row's field reading the
    // same key) stays subscribed. `removeQueries` destroys a query mid-fetch with a silent cancel,
    // and an observer still holding it then waits forever — an endless spinner and an empty list.
    // Invalidation refetches what is still observed while the loaded options stay on screen.
    void queryClient.invalidateQueries({ queryKey: [...config.optionsQueryKey], exact: false });
  };

  const pages = useInfiniteQuery({
    queryKey: [...config.optionsQueryKey, { query: appliedQuery, pageSize }],
    queryFn: ({ pageParam }) =>
      config.fetchPage({ query: appliedQuery, limit: pageSize, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: nextSearchSelectPageOffset,
    retry: false,
  });

  const selectedQuery = config.selection.kind === 'query' ? config.selection : null;
  const selected = useQuery({
    // The internal key is observed only for the disabled provided-selection branch; every active
    // selected-record query is required by the type above to carry its feature-owned key.
    queryKey: selectedQuery?.queryKey ?? ['search-select', 'provided-selection'],
    queryFn: () => selectedQuery?.fetchSelected(config.selectedValue) ?? Promise.resolve(null),
    enabled: config.selectedValue !== '' && selectedQuery !== null,
    retry: false,
  });

  const loadedOptions = (pages.data?.pages ?? []).flatMap((page) =>
    page.items.map((item) => config.toOption(item)),
  );
  const total = pages.data?.pages[0]?.total ?? 0;
  // A selected value can fall outside the loaded page: a different search term, an older
  // document, or an archived card. Its feature either fetches it separately or supplies the
  // result of a parent batch so the field retains a label rather than showing a bare identifier.
  const resolvedSelection = resolveSearchSelectSelection(
    config.selection,
    config.selectedValue === '' ? null : (selected.data ?? null),
    config.selectedValue === '' ? null : selected.error,
    config.toOption,
  );
  const optionState = searchSelectOptionState(
    loadedOptions,
    config.selectedValue,
    resolvedSelection.option,
  );

  return {
    ...optionState,
    retainedOption:
      optionState.options.length > loadedOptions.length ? resolvedSelection.option : null,
    total,
    hasNextPage: pages.hasNextPage ?? false,
    isLoading: pages.isLoading,
    // Selected-value resolution may be its own query or a parent batch. Either failure must reach
    // the same visible feedback as a page failure; otherwise a saved value quietly degrades to a
    // bare identifier with no Ukrainian explanation from the feature fetcher.
    isError: pages.isError || resolvedSelection.error !== null,
    errorMessage: searchSelectErrorMessage(pages.error, resolvedSelection.error),
    isFetchingNextPage: pages.isFetchingNextPage,
    isEmptyCatalog: pages.isSuccess && appliedQuery === '' && total === 0,
    setQuery: setEnteredQuery,
    loadMore: () => {
      if (pages.hasNextPage && !pages.isFetchingNextPage) {
        void pages.fetchNextPage();
      }
    },
    reset,
  };
}
