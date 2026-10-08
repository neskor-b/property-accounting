import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { ReferenceDto } from '../../../shared/contracts';
import type { ReferenceKind } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';

// Kind is part of the key: LOCATION, RESPONSIBLE_PERSON, STATUS, ACCOUNTING_BOOK and
// DOCUMENT_REGISTER are five distinct catalogs and must never share a cache entry.
// Private to the feature — the hook is its API.
const referenceKeys = {
  all: ['references'] as const,
  lists: () => [...referenceKeys.all, 'list'] as const,
  list: (kind: ReferenceKind) => [...referenceKeys.lists(), kind] as const,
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
    },
  });
}

// Renaming a catalog record (the `update` channel is an operation that is precisely a rename, the hook name
// reflects this action, not the channel name). Invalidation, as in useCreateReference, targets only
// this catalog kind.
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
      // LOCATION and STATUS feed the setup progress on the home screen; RESPONSIBLE_PERSON is not
      // part of it, but is needed there for the cost distribution by responsible people.
      if (kind === 'LOCATION' || kind === 'RESPONSIBLE_PERSON' || kind === 'STATUS')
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
      // Mirrors `useRenameReference`: LOCATION and STATUS are part of the setup progress
      // on the home screen, so the disappearance of the last active record must return the step to the unfinished ones;
      // RESPONSIBLE_PERSON is invalidated for the same reason as above: the cost distribution
      // by responsible people, not the setup progress.
      if (kind === 'LOCATION' || kind === 'RESPONSIBLE_PERSON' || kind === 'STATUS') {
        void invalidateHome(queryClient);
      }
    },
  });
}
