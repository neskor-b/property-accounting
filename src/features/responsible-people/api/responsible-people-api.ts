import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LocationUpdateRequest } from '../../../shared/locations/contract';
import { invokeAccountingApi, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';
import { invalidateReferenceOptions, useDeactivateReference } from '../../references';
import type {
  PersonAttributeDto,
  ResponsiblePersonCreateRequest,
  ResponsiblePersonDto,
  ResponsiblePersonUpdateRequest,
} from '../../../shared/responsible-people/contract';

const responsiblePeopleKeys = {
  all: ['responsible-people'] as const,
  attributes: () => [...responsiblePeopleKeys.all, 'attributes'] as const,
  people: () => [...responsiblePeopleKeys.all, 'people'] as const,
  list: (includeInactive: boolean) => [...responsiblePeopleKeys.people(), includeInactive] as const,
};

export function usePersonAttributesQuery() {
  return useQuery(
    queryOptions({
      queryKey: responsiblePeopleKeys.attributes(),
      queryFn: (): Promise<readonly PersonAttributeDto[]> =>
        invokeAccountingApi(
          () => window.accountingApi.responsiblePeople.listAttributes({}),
          'Не вдалося завантажити реквізити осіб',
        ),
    }),
  );
}

export function useResponsiblePeopleQuery(input: { readonly includeInactive: boolean }) {
  return useQuery(
    queryOptions({
      queryKey: responsiblePeopleKeys.list(input.includeInactive),
      queryFn: (): Promise<readonly ResponsiblePersonDto[]> =>
        invokeAccountingApi(
          () =>
            window.accountingApi.responsiblePeople.list({ includeInactive: input.includeInactive }),
          'Не вдалося завантажити відповідальних осіб',
        ),
    }),
  );
}

/** Refreshes the people cache after a person is deleted through the catalogs' channel. */
export function useInvalidateResponsiblePeople(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() });
}

function useInvalidateAttributes() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.attributes() });
}

export function useCreatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (name: string): Promise<PersonAttributeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.createAttribute({ name }),
        'Не вдалося створити реквізит',
      ),
    onSuccess: invalidate,
  });
}

export function useRenamePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (request: { readonly id: string; readonly name: string }): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.renameAttribute(request),
        'Не вдалося перейменувати реквізит',
      ),
    onSuccess: invalidate,
  });
}

export function useSetAttributeShownInTable() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (request: { readonly id: string; readonly shown: boolean }): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.setAttributeShownInTable(request),
        'Не вдалося змінити показ реквізиту в таблиці',
      ),
    onSuccess: invalidate,
  });
}

export function useActivatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (id: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.activateAttribute({ id }),
        'Не вдалося активувати реквізит',
      ),
    onSuccess: invalidate,
  });
}

export function useDeactivatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (id: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.deactivateAttribute({ id }),
        'Не вдалося деактивувати реквізит',
      ),
    onSuccess: invalidate,
  });
}

export function useDeletePersonAttribute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.deleteAttribute({ id }),
        'Не вдалося видалити реквізит',
      ),
    // Deletion also removes person values, so both attribute and person queries change.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.all }),
  });
}

// A person is read in two caches: its own (with requisites) and the catalog one, which feeds
// `ReferenceSelect` and the form hints, so a change refreshes both. A refusal caused by a requisite that was
// deactivated meanwhile refetches the requisites list: the form will show the current fields.
function usePersonSaveEffects() {
  const queryClient = useQueryClient();
  const invalidateAttributes = useInvalidateAttributes();
  return {
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() }),
        invalidateReferenceOptions(queryClient, 'RESPONSIBLE_PERSON'),
        invalidateHome(queryClient),
      ]);
    },
    onError: async (error: unknown) => {
      if (publicErrorOf(error, '')?.code.startsWith('PERSON_ATTRIBUTE_'))
        await invalidateAttributes();
    },
  };
}

export function useCreateResponsiblePerson() {
  return useMutation({
    mutationFn: (request: ResponsiblePersonCreateRequest): Promise<{ readonly id: string }> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.create(request),
        'Не вдалося створити відповідальну особу',
      ),
    ...usePersonSaveEffects(),
  });
}

export function useUpdateResponsiblePerson() {
  return useMutation({
    mutationFn: (request: ResponsiblePersonUpdateRequest): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.responsiblePeople.update(request),
        'Не вдалося зберегти відповідальну особу',
      ),
    ...usePersonSaveEffects(),
  });
}

// Saves a location's name and assigned people in one action and refreshes both the locations
// catalog and the people cache, since assignments are read from each person's `locationIds`.
export function useUpdateLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: LocationUpdateRequest): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.locations.update(request),
        'Не вдалося зберегти місце зберігання',
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() }),
        invalidateReferenceOptions(queryClient, 'LOCATION'),
        invalidateHome(queryClient),
      ]);
    },
  });
}

// Deactivates through the catalogs' channel and refreshes this feature's own people cache.
export function useDeactivateResponsiblePerson() {
  const queryClient = useQueryClient();
  const deactivate = useDeactivateReference('RESPONSIBLE_PERSON');
  return useMutation({
    mutationFn: (id: string): Promise<void> => deactivate.mutateAsync(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() }),
  });
}
