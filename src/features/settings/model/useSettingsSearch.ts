import { getRouteApi } from '@tanstack/react-router';
import type { OperationTypeListFilter } from '../../operation-types';
import { useRouteSearchText } from '../../../renderer/lib/use-route-search-text';
import { settingsSearchParamsSchema, type SettingsTab } from './settings-tab';

const settingsRoute = getRouteApi('/settings');

export function useSettingsSearch() {
  const { tab, query, page, pageSize, mechanism, showInactive } = settingsRoute.useSearch();
  const navigate = settingsRoute.useNavigate();
  const { text: enteredQuery, setText: setEnteredQuery } = useRouteSearchText({
    routeText: query,
    commit: (text) => {
      navigate({ search: (current) => ({ ...current, query: text, page: 1 }) });
    },
  });

  return {
    tab,
    pagination: {
      current: page,
      pageSize,
      onChange: (nextPage: number, nextPageSize: number) => {
        void navigate({
          search: (current) => ({
            ...current,
            page: nextPageSize === pageSize ? nextPage : 1,
            pageSize: settingsSearchParamsSchema.shape.pageSize.parse(nextPageSize),
          }),
        });
      },
    },
    query,
    operationTypeFilter: { mechanism, showInactive } satisfies OperationTypeListFilter,
    setOperationTypeFilter: (next: OperationTypeListFilter) => {
      void navigate({ search: (current) => ({ ...current, ...next, page: 1 }) });
    },
    enteredQuery,
    setEnteredQuery,
    // The search applies to the list of one tab: in the neighbouring tab the same text would mean
    // a different selection, so switching the tab resets it.
    selectTab: (nextTab: SettingsTab) => {
      setEnteredQuery('');
      navigate({
        search: (current) => ({
          ...current,
          tab: nextTab,
          query: '',
          page: 1,
          mechanism: 'ALL',
          showInactive: true,
        }),
      });
    },
  };
}
