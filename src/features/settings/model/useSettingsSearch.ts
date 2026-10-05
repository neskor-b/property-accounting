import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import { type SettingsTab } from './settings-tab';

const settingsRoute = getRouteApi('/settings');

export function useSettingsSearch() {
  const { tab, query } = settingsRoute.useSearch();
  const navigate = settingsRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  useEffect(() => {
    // Маршрут авторитетний, коли користувач повертається стрілками історії вікна.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(() => {
    if (enteredQuery !== query) {
      navigate({ search: (current) => ({ ...current, query: enteredQuery }) });
    }
  }, 300, [enteredQuery]);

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
