import { getRouteApi } from '@tanstack/react-router';
import { useRouteSearchText } from '../../../renderer/lib/use-route-search-text';
import { useGeneratedDocumentListQuery } from '../api/document-template-api';

const listRoute = getRouteApi('/tools/document-templates');
const pageSize = 20;

export function useGeneratedDocumentSearch() {
  const { tab, query, templateId, page } = listRoute.useSearch();
  const navigate = listRoute.useNavigate();
  const { text: enteredQuery, setText: setEnteredQuery } = useRouteSearchText({
    routeText: query,
    commit: (text) => {
      if (tab === 'generated') {
        navigate({ search: (current) => ({ ...current, query: text, page: 1 }) });
      }
    },
  });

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
    setTemplateId: (nextTemplateId: string | undefined) =>
      navigate({
        search: (current) => ({ ...current, templateId: nextTemplateId, page: 1 }),
      }),
    setPage: (nextPage: number) =>
      navigate({
        search: (current) => ({ ...current, page: nextPage }),
      }),
  };
}
