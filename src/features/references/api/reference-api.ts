import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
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

// Фіча `responsible-people` редагує особу власним каналом, а `ReferenceSelect` читає особи цим
// кешем: після збереження особи кеш цього виду мусить оновитися.
export function invalidateReferenceOptions(queryClient: QueryClient, kind: ReferenceKind): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
}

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
      // A normal invalidation: every mounted consumer of this kind — the settings table included —
      // refetches and sees the new entry like any other query result. The field that just created
      // it still gets the entry directly from the mutation's return value (§8.7); this only keeps
      // the rest of the screen in sync.
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
    },
    retry: false,
  });
}

// Перейменування довідникового запису (канал `update` — операція саме зміна назви, назва хука
// відображає цю дію, а не назву каналу). Інвалідація, як і в useCreateReference, націлена лише
// на цей вид довідника.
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
      // LOCATION і STATUS живлять прогрес налаштування на головній; RESPONSIBLE_PERSON туди
      // не входить, але потрібна там для розподілу вартості за відповідальними особами.
      if (kind === 'LOCATION' || kind === 'RESPONSIBLE_PERSON' || kind === 'STATUS') void invalidateHome(queryClient);
    },
    retry: false,
  });
}

// Деактивація довідникового запису. Запис лишається в довіднику (історія операцій його
// потребує), але зникає з вибору для нових операцій — інвалідація так само за видом.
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
      // Дзеркально до `useRenameReference`: LOCATION і STATUS входять у прогрес налаштування
      // на головній, тож зникнення останнього активного запису має повертати крок у невиконані;
      // RESPONSIBLE_PERSON інвалідується з тієї самої причини, що й вище, — розподіл вартості
      // за відповідальними особами, не прогрес налаштування.
      if (kind === 'LOCATION' || kind === 'RESPONSIBLE_PERSON' || kind === 'STATUS') {
        void invalidateHome(queryClient);
      }
    },
    retry: false,
  });
}
