import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import { useGeneratedDocumentListQuery } from '../api/document-template-api';

const listRoute = getRouteApi('/tools/document-templates');
const pageSize = 20;

export function useGeneratedDocumentSearch() {
  const { tab, query, templateId, page } = listRoute.useSearch();
  const navigate = listRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  useEffect(() => {
    // Route search is authoritative when returning through the window history controls.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(() => {
    if (tab === 'generated' && enteredQuery !== query) {
      navigate({ search: (current) => ({ ...current, query: enteredQuery, page: 1 }) });
    }
  }, 300, [enteredQuery, tab]);

  const search = useGeneratedDocumentListQuery({
    query,
    ...(templateId ? { templateId } : {}),
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  return {
    tab,
    query,
    templateId,
    page,
    pageSize,
    enteredQuery,
    setEnteredQuery,
    search,
    setTemplateId: (nextTemplateId: string | undefined) => navigate({
      search: (current) => ({ ...current, templateId: nextTemplateId, page: 1 }),
    }),
    setPage: (nextPage: number) => navigate({
      search: (current) => ({ ...current, page: nextPage }),
    }),
  };
}
