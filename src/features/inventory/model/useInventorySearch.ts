import { useState } from 'react';
import { useDebounce } from 'react-use';
import { useInventorySearchQuery } from '../api/inventory-api';

const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

export function useInventorySearch() {
  const [enteredQuery, setEnteredQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  useDebounce(
    () => {
      setSearchQuery(enteredQuery);
      setPage(1);
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const offset = (page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery({ query: searchQuery, limit: inventoryPageSize, offset });

  return {
    enteredQuery,
    setEnteredQuery,
    page,
    setPage,
    pageSize: inventoryPageSize,
    search,
  };
}
