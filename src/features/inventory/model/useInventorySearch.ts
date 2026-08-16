import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/use-debounced-callback';
import { useInventorySearchQuery } from '../api/inventory-api';
import type { InventorySearchParams } from './inventory-search-params';

const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

export function useInventorySearch(
  params: InventorySearchParams,
  setParams: (next: Partial<InventorySearchParams>) => void,
) {
  const [enteredQuery, setEnteredQuery] = useState(params.query);

  useEffect(() => {
    setEnteredQuery(params.query);
  }, [params.query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== params.query) {
        setParams({ query: enteredQuery, page: 1 });
      }
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const offset = (params.page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery({ query: params.query, limit: inventoryPageSize, offset });

  return {
    enteredQuery,
    setEnteredQuery,
    page: params.page,
    setPage: (page: number) => setParams({ page }),
    pageSize: inventoryPageSize,
    search,
  };
}
