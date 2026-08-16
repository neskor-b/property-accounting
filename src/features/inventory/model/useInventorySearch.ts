import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/use-debounced-callback';
import { useInventorySearchQuery } from '../api/inventory-api';

const inventoryListRoute = getRouteApi('/inventory');
const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

export function useInventorySearch() {
  const { query, page } = inventoryListRoute.useSearch();
  const navigate = inventoryListRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  // The route is the authority: returning to a filtered list must refill the input.
  useEffect(() => {
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== query) {
        navigate({ search: (current) => ({ ...current, query: enteredQuery, page: 1 }) });
      }
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const offset = (page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery({ query, limit: inventoryPageSize, offset });

  return {
    enteredQuery,
    setEnteredQuery,
    page,
    setPage: (nextPage: number) => navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: inventoryPageSize,
    search,
  };
}
