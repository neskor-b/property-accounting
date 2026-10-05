import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PersonAttributeDto, ResponsiblePersonDto } from '../../../shared/contracts';
import type { LocationAssignRequest, LocationUnassignRequest, ResponsiblePersonCreateRequest, ResponsiblePersonUpdateRequest } from '../../../shared/schemas';
import { invokeAccountingApi, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';
import { invalidateReferenceOptions, useDeactivateReference } from '../../references';

const responsiblePeopleKeys = {
  all: ['responsible-people'] as const,
  attributes: () => [...responsiblePeopleKeys.all, 'attributes'] as const,
  people: () => [...responsiblePeopleKeys.all, 'people'] as const,
  list: (includeInactive: boolean) => [...responsiblePeopleKeys.people(), includeInactive] as const,
};

export function usePersonAttributesQuery() {
  return useQuery(queryOptions({
    queryKey: responsiblePeopleKeys.attributes(),
    queryFn: (): Promise<readonly PersonAttributeDto[]> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.listAttributes(),
      'Не вдалося завантажити реквізити осіб',
    ),
    retry: false,
  }));
}

export function useResponsiblePeopleQuery(input: { readonly includeInactive: boolean }) {
  return useQuery(queryOptions({
    queryKey: responsiblePeopleKeys.list(input.includeInactive),
    queryFn: (): Promise<readonly ResponsiblePersonDto[]> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.list({ includeInactive: input.includeInactive }),
      'Не вдалося завантажити відповідальних осіб',
    ),
    retry: false,
  }));
}

function useInvalidateAttributes() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.attributes() });
}

export function useCreatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (name: string): Promise<PersonAttributeDto> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.createAttribute(name),
      'Не вдалося створити реквізит',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useRenamePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (request: { readonly id: string; readonly name: string }): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.renameAttribute(request),
      'Не вдалося перейменувати реквізит',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useSetAttributeShownInTable() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (request: { readonly id: string; readonly shown: boolean }): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.setAttributeShownInTable(request),
      'Не вдалося змінити показ реквізиту в таблиці',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useActivatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (id: string): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.activateAttribute(id),
      'Не вдалося активувати реквізит',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useDeactivatePersonAttribute() {
  const invalidate = useInvalidateAttributes();
  return useMutation({
    mutationFn: (id: string): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.deactivateAttribute(id),
      'Не вдалося деактивувати реквізит',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useDeletePersonAttribute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.deleteAttribute(id),
      'Не вдалося видалити реквізит',
    ),
    // Deletion also removes person values, so both attribute and person queries change.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.all }),
    retry: false,
  });
}

// Особа читається в двох кешах: власному (з реквізитами) і довідниковому, з якого живляться
// `ReferenceSelect` та підказки форм, тож зміна оновлює обидва. Відмова через реквізит, що встиг
// деактивуватись, перезапитує перелік реквізитів: форма покаже актуальні поля.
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
      if (publicErrorOf(error, '')?.code.startsWith('PERSON_ATTRIBUTE_')) await invalidateAttributes();
    },
  };
}

export function useCreateResponsiblePerson() {
  return useMutation({
    mutationFn: (request: ResponsiblePersonCreateRequest): Promise<{ readonly id: string }> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.create(request),
      'Не вдалося створити відповідальну особу',
    ),
    ...usePersonSaveEffects(),
    retry: false,
  });
}

export function useUpdateResponsiblePerson() {
  return useMutation({
    mutationFn: (request: ResponsiblePersonUpdateRequest): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.update(request),
      'Не вдалося зберегти відповідальну особу',
    ),
    ...usePersonSaveEffects(),
    retry: false,
  });
}

// Закріплення з боку місця змінює лише пари «місце — особа»: ПІБ, реквізити й довідник осіб не зачіпає.
function useInvalidatePeople() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() });
}

export function useAssignPersonToLocation() {
  const invalidate = useInvalidatePeople();
  return useMutation({
    mutationFn: (request: LocationAssignRequest): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.assignToLocation(request),
      'Не вдалося закріпити особу',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useUnassignPersonFromLocation() {
  const invalidate = useInvalidatePeople();
  return useMutation({
    mutationFn: (request: LocationUnassignRequest): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.unassignFromLocation(request),
      'Не вдалося відкріпити особу',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

// Деактивація йде існуючим каналом довідників (рішення 63); власний кеш осіб оновлюється тут.
export function useDeactivateResponsiblePerson() {
  const queryClient = useQueryClient();
  const deactivate = useDeactivateReference('RESPONSIBLE_PERSON');
  return useMutation({
    mutationFn: (id: string): Promise<void> => deactivate.mutateAsync(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() }),
    retry: false,
  });
}
