import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReferenceDto } from '../../../shared/contracts';
import type { ReferenceKind } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

// Kind is part of the key: LOCATION, RESPONSIBLE_PERSON, STATUS, ACCOUNTING_BOOK and
// DOCUMENT_REGISTER are five distinct catalogs and must never share a cache entry.
// Private to the feature — the hook is its API.
const referenceKeys = {
  all: ['references'] as const,
  lists: () => [...referenceKeys.all, 'list'] as const,
  list: (kind: ReferenceKind) => [...referenceKeys.lists(), kind] as const,
};

export function useReferenceOptions(kind: ReferenceKind) {
  return useQuery(queryOptions({
    queryKey: referenceKeys.list(kind),
    queryFn: (): Promise<readonly ReferenceDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.references.list({ kind, includeInactive: true }),
        'Не вдалося завантажити довідник',
      ),
    retry: false,
  }));
}

// Створення довідникового запису з форми, що ним користується (§8.7). Інвалідація націлена на
// один вид: п'ять довідників — п'ять незалежних кешів, і створення книги не має причини
// перевантажувати статуси.
export function useCreateReference(kind: ReferenceKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string): Promise<ReferenceDto> =>
      invokeAccountingApi(
        () => window.accountingApi.references.create({ kind, name }),
        'Не вдалося створити довідниковий запис',
      ),
    onSuccess: () => {
      // refetchType: 'none' — the field that just created this entry gets it directly from the
      // mutation's return value (§8.7), so this only needs to mark the cache stale; a still-mounted
      // consumer of the same kind will not see the new entry until it remounts.
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind), refetchType: 'none' });
    },
    retry: false,
  });
}
