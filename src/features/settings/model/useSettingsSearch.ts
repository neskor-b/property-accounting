import { getRouteApi } from '@tanstack/react-router';
import { useRouteSearchText } from '../../../renderer/lib/use-route-search-text';
import { type SettingsTab } from './settings-tab';

const settingsRoute = getRouteApi('/settings');

export function useSettingsSearch() {
  const { tab, query } = settingsRoute.useSearch();
  const navigate = settingsRoute.useNavigate();
  const { text: enteredQuery, setText: setEnteredQuery } = useRouteSearchText({
    routeText: query,
    commit: (text) => {
      navigate({ search: (current) => ({ ...current, query: text }) });
    },
  });

  return {
    tab,
    query,
    enteredQuery,
    setEnteredQuery,
    // Пошук стосується переліку однієї вкладки: у сусідній вкладці той самий текст означав би
    // інший відбір, тож перемикання вкладки його скидає.
    selectTab: (nextTab: SettingsTab) => {
      setEnteredQuery('');
      navigate({ search: (current) => ({ ...current, tab: nextTab, query: '' }) });
    },
  };
}
