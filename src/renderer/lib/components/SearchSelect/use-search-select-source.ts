import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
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
};

export type SearchSelectPage<Item> = {
  readonly items: readonly Item[];
  readonly total: number;
};

export type SearchSelectPageRequest = {
  readonly query: string;
  readonly limit: number;
  readonly offset: number;
};

export type SearchSelectSourceConfig<Item> = {
  // Keys belong to the feature (docs/rules/renderer.md §4), so both come from outside: this
  // module knows no entity and invalidates nothing.
  readonly optionsQueryKey: readonly unknown[];
  // A feature that lets this source fetch an out-of-page selected record supplies its own key, so
  // that read can share a cache with other consumers of the same summary.
  readonly selectedQueryKey?: readonly unknown[];
  // A parent that already reads selected records in one batch supplies the matching option here.
  // `null` means that batched read has not resolved it (or found no record), so this source must
  // not issue its own per-field fallback request.
  readonly selectedOption?: SearchSelectOption | null;
  readonly fetchPage: (request: SearchSelectPageRequest) => Promise<SearchSelectPage<Item>>;
  readonly fetchSelected?: (id: string) => Promise<Item | null>;
  readonly toOption: (item: Item) => SearchSelectOption;
  // '' means nothing is selected — the sentinel already used by every form in the project.
  readonly selectedValue: string;
  readonly pageSize?: number;
};

export type SearchSelectSource = {
  readonly options: readonly SearchSelectOption[];
  readonly total: number;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly errorMessage: string | null;
  readonly isFetchingNextPage: boolean;
  // An empty catalog is distinct from an empty search result; §8.7 requires naming the former
  // when the field appears.
  readonly isEmptyCatalog: boolean;
  readonly setQuery: (text: string) => void;
  readonly loadMore: () => void;
};

export function useSearchSelectSource<Item>(
  config: SearchSelectSourceConfig<Item>,
): SearchSelectSource {
  const pageSize = config.pageSize ?? defaultPageSize;
  const [enteredQuery, setEnteredQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  useDebouncedCallback(
    () => setAppliedQuery(enteredQuery),
    searchDebounceMilliseconds,
    [enteredQuery],
  );

  const pages = useInfiniteQuery({
    queryKey: [...config.optionsQueryKey, { query: appliedQuery, pageSize }],
    queryFn: ({ pageParam }) =>
      config.fetchPage({ query: appliedQuery, limit: pageSize, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage: SearchSelectPage<Item>, loadedPages: SearchSelectPage<Item>[]) => {
      const loadedCount = loadedPages.reduce((count, page) => count + page.items.length, 0);
      return loadedCount < lastPage.total ? loadedCount : undefined;
    },
    retry: false,
  });

  const selected = useQuery({
    queryKey: config.selectedQueryKey ?? ['search-select', 'selected'],
    queryFn: () => config.fetchSelected?.(config.selectedValue) ?? Promise.resolve(null),
    enabled:
      config.selectedValue !== '' &&
      config.selectedOption === undefined &&
      config.fetchSelected !== undefined,
    retry: false,
  });

  const loadedOptions = (pages.data?.pages ?? []).flatMap((page) =>
    page.items.map((item) => config.toOption(item)),
  );
  const total = pages.data?.pages[0]?.total ?? 0;
  const isSelectedLoaded =
    config.selectedValue === '' ||
    loadedOptions.some((option) => option.value === config.selectedValue);
  // A selected value can fall outside the loaded page: a different search term, an older
  // document, or an archived card. Fetching it separately retains its label rather than showing
  // a bare identifier.
  const fetchedSelectedOption = selected.data ? config.toOption(selected.data) : null;
  const resolvedSelectedOption =
    config.selectedOption === undefined ? fetchedSelectedOption : config.selectedOption;
  const selectedOption = isSelectedLoaded ? null : resolvedSelectedOption;

  return {
    options: selectedOption ? [selectedOption, ...loadedOptions] : loadedOptions,
    total,
    isLoading: pages.isLoading,
    isError: pages.isError,
    errorMessage: pages.error?.message ?? null,
    isFetchingNextPage: pages.isFetchingNextPage,
    isEmptyCatalog: pages.isSuccess && appliedQuery === '' && total === 0,
    setQuery: setEnteredQuery,
    // Keep this guard in the source so the component stays declarative; scroll fires frequently.
    loadMore: () => {
      if (pages.hasNextPage && !pages.isFetchingNextPage) {
        void pages.fetchNextPage();
      }
    },
  };
}
