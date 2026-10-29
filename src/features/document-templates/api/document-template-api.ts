import { useCallback } from 'react';
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  ComputationPreviewDto,
  DocumentTemplateDetailsDto,
  GeneratedDocumentSearchRequest,
  GenerationSourceRequest,
  GenerationValuesRequest,
  GrammaticalCase,
  InflectionRequestDto,
  TemplateFieldKind,
  TemplateAutofillDto,
  ServiceValuesDto,
  TemplateFieldRoleChoiceDto,
} from '../../../shared/document-templates/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

const templateKeys = {
  all: ['document-templates'] as const,
  list: () => [...templateKeys.all, 'list'] as const,
  details: () => [...templateKeys.all, 'detail'] as const,
  detail: (id: string) => [...templateKeys.details(), id] as const,
  autofills: () => [...templateKeys.all, 'autofill'] as const,
  autofill: (templateId: string, documentId: string | null) =>
    [...templateKeys.autofills(), templateId, documentId] as const,
  serviceValues: (dates: readonly (string | null)[]) =>
    [...templateKeys.all, 'service-values', dates] as const,
};

const generatedKeys = {
  all: ['generated-documents'] as const,
  lists: () => [...generatedKeys.all, 'list'] as const,
  list: (request: GeneratedDocumentSearchRequest) => [...generatedKeys.lists(), request] as const,
  values: (id: string) => [...generatedKeys.all, 'values', id] as const,
};

export function useTemplateListQuery() {
  return useQuery(
    queryOptions({
      queryKey: templateKeys.list(),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.documentTemplates.list({}),
          'Не вдалося завантажити шаблони',
        ),
    }),
  );
}

export function useTemplateQuery(id: string) {
  return useQuery(
    queryOptions({
      queryKey: templateKeys.detail(id),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.documentTemplates.get({ id }),
          'Не вдалося завантажити шаблон',
        ),
    }),
  );
}

/**
 * The «Експлуатація: початок» and «Експлуатація: термін» texts of the given share dates, on demand
 * and never cached: the terms depend on the current day, which the backend reads.
 */
export function useTemplateServiceValuesLoader() {
  const queryClient = useQueryClient();
  return (dates: readonly (string | null)[]): Promise<ServiceValuesDto> =>
    queryClient.fetchQuery({
      queryKey: templateKeys.serviceValues(dates),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.documentTemplates.serviceValues({ dates: [...dates] }),
          'Не вдалося обчислити строк експлуатації',
        ),
      staleTime: 0,
      gcTime: 0,
    });
}

/** The same texts as a query, for the example of a field in the template setup. */
export function useTemplateServiceValuesQuery(dates: readonly (string | null)[]) {
  return useQuery(
    queryOptions({
      queryKey: templateKeys.serviceValues(dates),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.documentTemplates.serviceValues({ dates: [...dates] }),
          'Не вдалося обчислити строк експлуатації',
        ),
      enabled: dates.length > 0,
    }),
  );
}

/** The operations a document is the basis of, ranked, as sources to fill a template from. Idle
 * without a document: a form opened from «Інструменти» is filled by hand. */
export function useTemplateAutofillQuery(input: {
  readonly templateId: string;
  readonly documentId: string | null;
}): UseQueryResult<TemplateAutofillDto> {
  const { templateId, documentId } = input;
  return useQuery(
    queryOptions({
      queryKey: templateKeys.autofill(templateId, documentId),
      queryFn: () => {
        if (documentId === null) throw new Error('Документ-підстава відсутній');
        return invokeAccountingApi(
          () => window.accountingApi.documentTemplates.autofill({ templateId, documentId }),
          'Не вдалося завантажити операції документа',
        );
      },
      enabled: documentId !== null,
    }),
  );
}

export function useTemplateImportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.import({}),
        'Не вдалося імпортувати шаблон',
      ),
    onSuccess: async (result) => {
      if (result.status === 'CREATED') {
        await queryClient.invalidateQueries({ queryKey: templateKeys.list() });
      }
    },
  });
}

export function useTemplateRenameMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { readonly id: string; readonly name: string }) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.rename({ id, name }),
        'Не вдалося перейменувати шаблон',
      ),
    onSuccess: async (_value, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: templateKeys.list() }),
        queryClient.invalidateQueries({ queryKey: templateKeys.detail(id) }),
        invalidateGeneratedDocuments(queryClient),
      ]);
    },
  });
}

export function useTemplateDeleteMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.delete({ id }),
        'Не вдалося видалити шаблон',
      ),
    onSuccess: async (_value, id) => {
      queryClient.removeQueries({ queryKey: templateKeys.detail(id), exact: true });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: templateKeys.list() }),
        invalidateGeneratedDocuments(queryClient),
      ]);
    },
  });
}

export function useTemplateOpenOriginalMutation() {
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.openOriginal({ id }),
        'Не вдалося відкрити оригінал шаблону',
      ),
    meta: { changesData: false },
  });
}

export function useTemplateFieldKindMutation(templateId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: {
      readonly list: string | null;
      readonly name: string;
      readonly kind: TemplateFieldKind;
      readonly computation?:
        import('../../../shared/document-templates/contract').ComputationDto | null;
      readonly attributeId: string | null;
      readonly role: TemplateFieldRoleChoiceDto | null;
    }) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.setFieldKind({ id: templateId, ...request }),
        'Не вдалося змінити тип поля',
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: templateKeys.detail(templateId) });
    },
  });
}

function useTemplateRoleMutation<Request, Value>(input: {
  readonly templateId: string;
  readonly call: (request: Request) => Promise<Value>;
}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: input.call,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: templateKeys.detail(input.templateId) });
    },
  });
}

export function useTemplateRoleCreateMutation(templateId: string) {
  return useTemplateRoleMutation({
    templateId,
    call: (request: { readonly list: string | null; readonly name: string }) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.createRole({ id: templateId, ...request }),
        'Не вдалося створити роль',
      ),
  });
}

export function useTemplateRoleRenameMutation(templateId: string) {
  return useTemplateRoleMutation({
    templateId,
    call: (request: { readonly roleId: string; readonly name: string }) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.renameRole({ id: templateId, ...request }),
        'Не вдалося перейменувати роль',
      ),
  });
}

export function useTemplateRoleDeleteMutation(templateId: string) {
  return useTemplateRoleMutation({
    templateId,
    call: (roleId: string) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.deleteRole({ id: templateId, roleId }),
        'Не вдалося видалити роль',
      ),
  });
}

export function useTemplateFieldCaseMutation(templateId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: {
      readonly list: string | null;
      readonly name: string;
      readonly grammaticalCase: GrammaticalCase;
    }) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.setFieldCase({ id: templateId, ...request }),
        'Не вдалося змінити відмінок поля',
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: templateKeys.detail(templateId) });
    },
  });
}

// Pure text transformation: nothing is cached and nothing is invalidated.
export function useInflectMutation() {
  return useMutation({
    mutationFn: (items: readonly InflectionRequestDto[]) =>
      invokeAccountingApi(
        () => window.accountingApi.documentTemplates.inflect({ items: [...items] }),
        'Не вдалося відмінити значення',
      ),
    meta: { changesData: false },
  });
}

// Inflection only reads, so the setup page asks for it as a query keyed by the texts: no effect, no stale result.
export function useInflectionPreviewQuery(items: readonly InflectionRequestDto[]) {
  return useQuery(
    queryOptions({
      queryKey: [...templateKeys.all, 'inflection-preview', items] as const,
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.documentTemplates.inflect({ items: [...items] }),
          'Не вдалося відмінити значення',
        ),
      enabled: items.length > 0,
    }),
  );
}

/** While the next page or filter loads, `data` keeps the previous result, so the table dims its
 * rows under a spinner instead of collapsing to an empty state. */
export function useGeneratedDocumentListQuery(request: GeneratedDocumentSearchRequest) {
  return useQuery({
    ...queryOptions({
      queryKey: generatedKeys.list(request),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.generatedDocuments.list(request),
          'Не вдалося завантажити сформовані документи',
        ),
    }),
    placeholderData: keepPreviousData,
  });
}

export function useGeneratedDocumentValuesQuery(id: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: generatedKeys.values(id ?? ''),
      queryFn: () => {
        if (id === undefined) throw new Error('Ідентифікатор сформованого документа відсутній');
        return invokeAccountingApi(
          () => window.accountingApi.generatedDocuments.getValues({ id }),
          'Не вдалося завантажити значення документа',
        );
      },
      enabled: id !== undefined,
    }),
  );
}

export async function invalidateGeneratedDocuments(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: generatedKeys.lists() });
}

export function useGenerateDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: {
      readonly templateId: string;
      readonly values: GenerationValuesRequest;
      readonly title: string;
      readonly documentId: string | null;
      readonly source: GenerationSourceRequest | null;
    }) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.generate(request),
        'Не вдалося сформувати документ',
      ),
    onSuccess: async () => {
      // A generation remembers the chosen sides and the source operation, which rank the next autofill.
      await Promise.all([
        invalidateGeneratedDocuments(queryClient),
        queryClient.invalidateQueries({ queryKey: templateKeys.list() }),
        queryClient.invalidateQueries({ queryKey: templateKeys.autofills() }),
      ]);
    },
  });
}

export function useGeneratedDocumentRenameMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, title }: { readonly id: string; readonly title: string }) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.rename({ id, title }),
        'Не вдалося перейменувати документ',
      ),
    onSuccess: async () => invalidateGeneratedDocuments(queryClient),
  });
}

export function useGeneratedDocumentLinkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, documentId }: { readonly id: string; readonly documentId: string }) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.link({ id, documentId }),
        'Не вдалося прив’язати файл до документа',
      ),
    onSuccess: async () => invalidateGeneratedDocuments(queryClient),
  });
}

export function useGeneratedDocumentUnlinkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.unlink({ id }),
        'Не вдалося відв’язати файл від документа',
      ),
    onSuccess: async () => invalidateGeneratedDocuments(queryClient),
  });
}

export function useGeneratedDocumentDeleteMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.delete({ id }),
        'Не вдалося видалити сформований документ',
      ),
    onSuccess: async (_value, id) => {
      queryClient.removeQueries({ queryKey: generatedKeys.values(id), exact: true });
      await Promise.all([
        invalidateGeneratedDocuments(queryClient),
        queryClient.invalidateQueries({ queryKey: templateKeys.list() }),
      ]);
    },
  });
}

export function useGeneratedDocumentOpenMutation() {
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.open({ id }),
        'Не вдалося відкрити сформований документ',
      ),
    meta: { changesData: false },
  });
}

export function useGeneratedDocumentSaveAsMutation() {
  return useMutation({
    mutationFn: (id: string) =>
      invokeAccountingApi(
        () => window.accountingApi.generatedDocuments.saveAs({ id }),
        'Не вдалося зберегти сформований документ',
      ),
    meta: { changesData: false },
  });
}

/** Keeps previous calculations visible while reading current inputs; selects only results and issues. */
export function useTemplateComputationQuery({
  template,
  values,
}: {
  readonly template: DocumentTemplateDetailsDto;
  readonly values: GenerationValuesRequest;
}) {
  const enabled = template.fieldKinds.some((setting) => setting.kind === 'COMPUTED');
  // Keep only visible calculations: changing unrelated text must not notify every result and cell.
  const select = useCallback(
    (preview: ComputationPreviewDto): ComputationPreviewDto => ({
      issues: preview.issues,
      values: {
        fields: Object.fromEntries(
          template.fieldKinds.flatMap((setting) =>
            setting.kind === 'COMPUTED' && setting.list === null
              ? [[setting.name, preview.values.fields[setting.name] ?? '']]
              : [],
          ),
        ),
        lists: Object.fromEntries(
          template.form.lists.map((list) => [
            list.name,
            (preview.values.lists[list.name] ?? []).map((row) =>
              Object.fromEntries(
                template.fieldKinds.flatMap((setting) =>
                  setting.kind === 'COMPUTED' && setting.list === list.name
                    ? [[setting.name, row[setting.name] ?? '']]
                    : [],
                ),
              ),
            ),
          ]),
        ),
      },
    }),
    [template.fieldKinds, template.form.lists],
  );
  return useQuery({
    queryKey: [
      ...templateKeys.detail(template.template.id),
      'computations',
      template.fieldKinds,
      values,
    ],
    queryFn: async ({ signal }) => {
      await waitForComputationInput(signal);
      return invokeAccountingApi(
        () =>
          window.accountingApi.documentTemplates.previewComputations({
            templateId: template.template.id,
            values,
          }),
        'Не вдалося обчислити значення',
      );
    },
    enabled,
    select,
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 0,
  });
}

// Cancel short-lived query keys before IPC so rapid typing does not repeatedly parse the DOCX.
const computationInputPauseMs = 200;
function waitForComputationInput(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, computationInputPauseMs);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}
