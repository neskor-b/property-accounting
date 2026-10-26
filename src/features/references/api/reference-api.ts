import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  CatalogRecordKind,
  ReferenceDto,
  ReferenceKind,
  ReferenceLinkDto,
} from '../../../shared/references/contract';
import { invokeAccountingApi, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';

// Kind is part of the key: LOCATION, RESPONSIBLE_PERSON, STATUS, ACCOUNTING_BOOK and
// DOCUMENT_REGISTER are five distinct catalogs and must never share a cache entry.
// Private to the feature — the hook is its API.
const referenceKeys = {
  all: ['references'] as const,
  lists: () => [...referenceKeys.all, 'list'] as const,
  list: (kind: CatalogRecordKind) => [...referenceKeys.lists(), kind] as const,
  usage: (kind: CatalogRecordKind) => [...referenceKeys.all, 'usage', kind] as const,
};

// The `responsible-people` feature edits a person through its own channel, and `ReferenceSelect` reads people through this
// cache: after a person is saved, the cache of this kind must be refreshed.
export function invalidateReferenceOptions(
  queryClient: QueryClient,
  kind: ReferenceKind,
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
}

export function useReferenceOptions(kind: ReferenceKind) {
  return useQuery(
    queryOptions({
      queryKey: referenceKeys.list(kind),
      queryFn: (): Promise<readonly ReferenceDto[]> =>
        invokeAccountingApi(
          () => window.accountingApi.references.list({ kind, includeInactive: true }),
          'Не вдалося завантажити довідник',
        ),
    }),
  );
}

// Creating a catalog record from the form that uses it (§8.7). Invalidation targets
// one kind: five catalogs are five independent caches, and creating a book has no reason
// to reload statuses.
export function useCreateReference(kind: ReferenceKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string): Promise<ReferenceDto> =>
      invokeAccountingApi(
        () => window.accountingApi.references.create({ kind, name }),
        'Не вдалося створити довідниковий запис',
      ),
    onSuccess: () => {
      // A normal invalidation: every mounted consumer of this kind — the settings table included —
      // refetches and sees the new entry like any other query result. The field that just created
      // it still gets the entry directly from the mutation's return value (§8.7); this only keeps
      // the rest of the screen in sync.
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
      void invalidateHome(queryClient);
    },
  });
}

// Renaming a catalog record (the `update` channel is an operation that is precisely a rename, the hook name
// reflects this action, not the channel name). Invalidation, as in useCreateReference, targets only
// this catalog kind and home groups that name its records.
export function useRenameReference(kind: ReferenceKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }): Promise<ReferenceDto> =>
      invokeAccountingApi(
        () => window.accountingApi.references.update({ kind, id, name }),
        'Не вдалося перейменувати довідниковий запис',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
      void invalidateHome(queryClient);
    },
  });
}

// Deactivating a catalog record. The record stays in the catalog (the operation history
// needs it) but disappears from the choice for new operations; invalidation is likewise by kind.
export function useDeactivateReference(kind: ReferenceKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.references.deactivate({ kind, id }),
        'Не вдалося деактивувати довідниковий запис',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
      void queryClient.invalidateQueries({ queryKey: referenceKeys.usage(kind) });
      void invalidateHome(queryClient);
    },
  });
}

// What links to each used record of a kind, read next to the list. The kind also covers document
// types and operation types, whose lists belong to their own features. A record missing from the map is
// unused. The backend decides again at deletion, so a stale map is safe (specification §5.6).
export function useReferenceUsage(kind: CatalogRecordKind) {
  return useQuery(
    queryOptions({
      queryKey: referenceKeys.usage(kind),
      queryFn: async (): Promise<ReadonlyMap<string, readonly ReferenceLinkDto[]>> => {
        const usage = await invokeAccountingApi(
          () => window.accountingApi.references.usage({ kind }),
          'Не вдалося перевірити використання запису',
        );
        return new Map(usage.map(({ recordId, links }) => [recordId, links]));
      },
    }),
  );
}

// Deleting an unused catalog record. A refusal means the data changed after the list was read, so
// the list and the usage are refetched and the menu item reflects the current state.
export function useDeleteReference(kind: CatalogRecordKind) {
  const queryClient = useQueryClient();
  const refreshKind = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) }),
      queryClient.invalidateQueries({ queryKey: referenceKeys.usage(kind) }),
    ]);
  return useMutation({
    mutationFn: (id: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.references.delete({ kind, id }),
        'Не вдалося видалити довідниковий запис',
      ),
    onSuccess: () => {
      void refreshKind();
      void invalidateHome(queryClient);
    },
    onError: (error) => {
      const code = publicErrorOf(error, '')?.code;
      if (code === 'CATALOG_RECORD_IN_USE' || code === 'CATALOG_RECORD_NOT_FOUND') {
        void refreshKind();
      }
    },
  });
}
