import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { isValidCalendarDate } from '../../domain/calendar-date';
import { identifierSchema } from '../ipc/identifier';
import type { InventorySummaryDto } from '../inventory/contract';
import type { OperationStateDto } from '../operations/contract';
import type { MovementPrimitive } from '../operations/movement';
import type { ResponsiblePersonDto } from '../responsible-people/contract';

export type TemplateSummaryDto = {
  readonly id: string;
  readonly name: string;
  readonly sourceFileName: string;
  readonly sourceSha256: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly generatedCount: number;
  readonly fieldNames: readonly string[];
};
export type TemplateFormDto = {
  readonly fields: readonly string[];
  readonly lists: readonly { readonly name: string; readonly columns: readonly string[] }[];
};
export type TemplateFieldKindDto = { readonly list: string | null; readonly name: string } & (
  | { readonly kind: Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE' | 'COMPUTED'> }
  | { readonly kind: 'PERSON_ATTRIBUTE'; readonly attributeId: string }
  | { readonly kind: 'COMPUTED'; readonly computation: ComputationDto }
);
export type TemplateFieldCaseDto = {
  readonly list: string | null;
  readonly name: string;
  readonly grammaticalCase: Exclude<GrammaticalCase, 'NOMINATIVE'>;
};
export type TemplateRoleDto = {
  readonly id: string;
  readonly list: string | null;
  readonly name: string;
};
export type TemplateFieldRoleDto = {
  readonly list: string | null;
  readonly name: string;
  readonly roleId: string;
};
export type TemplateFieldRoleChoiceDto =
  { readonly roleId: string } | { readonly newRoleName: string };
export type DocumentTemplateDetailsDto = {
  readonly template: TemplateSummaryDto;
  readonly form: TemplateFormDto;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
};
export type InflectedValueDto = {
  readonly text: string;
  readonly warning: 'GENDER_UNKNOWN' | 'NAME_NOT_RECOGNIZED' | null;
};
export type InflectionRequestDto = {
  readonly text: string;
  readonly grammaticalCase: GrammaticalCase;
  readonly as: 'PERSON_NAME' | 'PHRASE';
  readonly gender: 'MASCULINE' | 'FEMININE' | null;
};
export type GeneratedDocumentSummaryDto = {
  readonly id: string;
  readonly templateId: string | null;
  readonly templateName: string;
  readonly documentId: string | null;
  readonly title: string;
  readonly fileName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly documentLabel: string | null;
};
export type GeneratedDocumentValuesDto = {
  readonly templateId: string;
  readonly values: {
    fields: Record<string, string>;
    lists: Record<string, Record<string, string>[]>;
  };
  readonly discardedLabels: readonly string[];
};
export type HolderSideDto = 'SOURCE' | 'DESTINATION';
export type DateSourceDto = 'OPERATION_DATE' | 'DOCUMENT_DATE';
type ResolvedTargetDto<Option> = {
  readonly status: 'FILLED' | 'CHOOSE' | 'MISSING';
  readonly options: readonly Option[];
  readonly chosen: Option | null;
  readonly fromSavedChoice: boolean;
};
export type AutofillHolderDto = {
  readonly side: HolderSideDto;
  readonly locationId: string;
  readonly locationName: string;
  readonly person: ResponsiblePersonDto | null;
};
/** The share a line concerns: its service start and the two template texts for the day of reading. */
export type ShareServiceDto = {
  readonly servedSince: string | null;
  readonly start: string;
  readonly term: string;
};
export type AutofillLineDto = {
  readonly lineId: string;
  readonly item: InventorySummaryDto;
  readonly quantityMilli: number;
  readonly service: ShareServiceDto;
};
export type AutofillOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  /** ISO timestamp; tells apart operations of the same type, date and state. */
  readonly createdAt: string;
  readonly holders: readonly AutofillHolderDto[];
  readonly lines: readonly AutofillLineDto[];
  readonly roles: readonly ({ readonly roleId: string } & ResolvedTargetDto<HolderSideDto>)[];
  readonly locationFields: readonly ({
    readonly name: string;
  } & ResolvedTargetDto<HolderSideDto>)[];
  readonly dateFields: readonly ({ readonly name: string } & ResolvedTargetDto<DateSourceDto>)[];
  readonly inventory: ResolvedTargetDto<string> | null;
  readonly lists: readonly { readonly list: string; readonly status: 'FILLED' | 'MISSING' }[];
  readonly coverage: { readonly filled: number; readonly choose: number; readonly total: number };
};
/** Ranked: the default operation first. Empty when the document is no operation's basis. */
export type TemplateAutofillDto = {
  readonly documentDate: string | null;
  /** The calendar day the service terms were counted to. */
  readonly asOf: string;
  readonly operations: readonly AutofillOperationDto[];
};
/** The texts of each requested start date, in request order, counted to the same `asOf` day. */
export type ServiceValuesDto = {
  readonly asOf: string;
  readonly values: readonly ShareServiceDto[];
};
export type OpenReadOnlyCopyOutcomeDto = { readonly status: 'OPENED' | 'REVEALED' };

const documentTemplateListRequestSchema = z.strictObject({});
const documentTemplateGetRequestSchema = z.strictObject({ id: identifierSchema });
const documentTemplateImportRequestSchema = z.strictObject({});
const documentTemplateRenameRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
});
const documentTemplateDeleteRequestSchema = z.strictObject({ id: identifierSchema });
const documentTemplateOpenOriginalRequestSchema = z.strictObject({ id: identifierSchema });
export const templateFieldKindSchema = z.enum([
  'TEXT',
  'DATE',
  'RESPONSIBLE_PERSON',
  'LOCATION',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_NAME',
  'INVENTORY_NOMENCLATURE_NUMBER',
  'INVENTORY_NUMBER',
  'INVENTORY_UNIT',
  'INVENTORY_PRICE',
  'INVENTORY_CATEGORY',
  'INVENTORY_SERVICE_START',
  'INVENTORY_SERVICE_TERM',
  'OPERATION_QUANTITY',
  'PERSON_ATTRIBUTE',
  'COMPUTED',
]);
export type TemplateFieldKind = z.infer<typeof templateFieldKindSchema>;
export const grammaticalCaseSchema = z.enum([
  'NOMINATIVE',
  'GENITIVE',
  'DATIVE',
  'ACCUSATIVE',
  'ABLATIVE',
  'LOCATIVE',
  'VOCATIVE',
]);
export type GrammaticalCase = z.infer<typeof grammaticalCaseSchema>;
const documentTemplateSetFieldCaseRequestSchema = z.strictObject({
  id: identifierSchema,
  list: z.string().min(1).nullable(),
  name: z.string().min(1),
  grammaticalCase: grammaticalCaseSchema,
});
const documentTemplateInflectRequestSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        text: z.string().max(500),
        grammaticalCase: grammaticalCaseSchema,
        as: z.enum(['PERSON_NAME', 'PHRASE']),
        gender: z.enum(['MASCULINE', 'FEMININE']).nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export const computationSchema = z.discriminatedUnion('operation', [
  z.strictObject({
    operation: z.literal('COUNT'),
    list: z.string().min(1),
    format: z.enum(['NUMBER', 'QUANTITY', 'MONEY']),
  }),
  z.strictObject({
    operation: z.literal('SUM'),
    list: z.string().min(1),
    column: z.string().min(1),
    format: z.enum(['NUMBER', 'QUANTITY', 'MONEY']),
  }),
  z.strictObject({
    operation: z.enum(['PRODUCT', 'SUM_PRODUCT']),
    list: z.string().min(1),
    left: z.string().min(1),
    right: z.string().min(1),
    format: z.enum(['NUMBER', 'QUANTITY', 'MONEY']),
  }),
]);
export type ComputationDto = z.infer<typeof computationSchema>;
export type ComputationPreviewDto = {
  readonly values: GenerationValuesRequest;
  readonly issues: readonly {
    readonly list: string | null;
    readonly name: string;
    readonly rowIndex: number | null;
    readonly message: string;
  }[];
};
const documentTemplateSetFieldKindRequestSchema = z
  .strictObject({
    id: identifierSchema,
    list: z.string().min(1).nullable(),
    name: z.string().min(1),
    kind: templateFieldKindSchema,
    computation: computationSchema.nullable().optional(),
    attributeId: identifierSchema.nullable(),
    role: z
      .union([
        z.strictObject({ roleId: identifierSchema }),
        z.strictObject({ newRoleName: z.string() }),
      ])
      .nullable(),
  })
  .superRefine((request, context) => {
    if ((request.kind === 'COMPUTED') !== (request.computation != null))
      context.addIssue({
        code: 'custom',
        path: ['computation'],
        message: 'computation is set exactly for COMPUTED',
      });
    // The attribute is required for, and only allowed with, a person attribute field.
    if ((request.kind === 'PERSON_ATTRIBUTE') !== (request.attributeId !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['attributeId'],
        message: 'attributeId is set exactly for PERSON_ATTRIBUTE',
      });
    }
    // A role is required for, and only allowed with, a person field.
    const takesRole = request.kind === 'RESPONSIBLE_PERSON' || request.kind === 'PERSON_ATTRIBUTE';
    if (takesRole !== (request.role !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['role'],
        message: 'role is set exactly for person kinds',
      });
    }
  });
const documentTemplateCreateRoleRequestSchema = z.strictObject({
  id: identifierSchema,
  list: z.string().min(1).nullable(),
  name: z.string(),
});
const documentTemplateRenameRoleRequestSchema = z.strictObject({
  id: identifierSchema,
  roleId: identifierSchema,
  name: z.string(),
});
const documentTemplateDeleteRoleRequestSchema = z.strictObject({
  id: identifierSchema,
  roleId: identifierSchema,
});
const isOwnRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
// z.record reconstructs its output and drops an own `__proto__` key. Keep the
// validated input object so every literal Word tag survives the IPC boundary.
const stringValuesSchema = z.custom<Record<string, string>>(
  (value) => isOwnRecord(value) && Object.values(value).every((entry) => typeof entry === 'string'),
);
const listValuesSchema = z.custom<Record<string, Record<string, string>[]>>(
  (value) =>
    isOwnRecord(value) &&
    Object.values(value).every(
      (rows) =>
        Array.isArray(rows) && rows.every((row) => stringValuesSchema.safeParse(row).success),
    ),
);
const generationValuesSchema = z.strictObject({
  fields: stringValuesSchema,
  lists: listValuesSchema,
});
export type GenerationValuesRequest = z.infer<typeof generationValuesSchema>;
const holderSideSchema = z.enum(['SOURCE', 'DESTINATION']);
const generationSourceSchema = z.strictObject({
  operationId: identifierSchema,
  roleSides: z.array(z.strictObject({ roleId: identifierSchema, side: holderSideSchema })).max(100),
  fieldSources: z
    .array(
      z.strictObject({
        field: z.string().min(1).max(500),
        source: z.enum(['SOURCE', 'DESTINATION', 'OPERATION_DATE', 'DOCUMENT_DATE']),
      }),
    )
    .max(100),
});
export type GenerationSourceRequest = z.infer<typeof generationSourceSchema>;
const generatedDocumentGenerateRequestSchema = z.strictObject({
  templateId: identifierSchema,
  values: generationValuesSchema,
  title: z.string(),
  documentId: identifierSchema.nullable(),
  source: generationSourceSchema.nullable(),
});
const generatedDocumentListRequestSchema = z.strictObject({
  query: z.string(),
  templateId: identifierSchema.optional(),
  documentId: identifierSchema.optional(),
  limit: z.number().int().positive().max(200),
  offset: z.number().int().nonnegative(),
});
const generatedDocumentGetValuesRequestSchema = z.strictObject({ id: identifierSchema });
const generatedDocumentRenameRequestSchema = z.strictObject({
  id: identifierSchema,
  title: z.string(),
});
const generatedDocumentLinkRequestSchema = z.strictObject({
  id: identifierSchema,
  documentId: identifierSchema,
});
const generatedDocumentUnlinkRequestSchema = z.strictObject({ id: identifierSchema });
const generatedDocumentDeleteRequestSchema = z.strictObject({ id: identifierSchema });
const generatedDocumentOpenRequestSchema = z.strictObject({ id: identifierSchema });
const generatedDocumentSaveAsRequestSchema = z.strictObject({ id: identifierSchema });

export type GeneratedDocumentSearchRequest = z.infer<typeof generatedDocumentListRequestSchema>;

/** The `documentTemplates` namespace of `AccountingApi`. */
export const documentTemplatesChannels = {
  list: defineChannel<readonly TemplateSummaryDto[]>()({
    name: 'accounting:document-templates:list',
    request: documentTemplateListRequestSchema,
  }),
  get: defineChannel<DocumentTemplateDetailsDto>()({
    name: 'accounting:document-templates:get',
    request: documentTemplateGetRequestSchema,
  }),
  import: defineChannel<
    { readonly status: 'CREATED'; readonly id: string } | { readonly status: 'CANCELLED' }
  >()({
    name: 'accounting:document-templates:import',
    request: documentTemplateImportRequestSchema,
  }),
  rename: defineChannel<void>()({
    name: 'accounting:document-templates:rename',
    request: documentTemplateRenameRequestSchema,
  }),
  delete: defineChannel<void>()({
    name: 'accounting:document-templates:delete',
    request: documentTemplateDeleteRequestSchema,
  }),
  openOriginal: defineChannel<OpenReadOnlyCopyOutcomeDto>()({
    name: 'accounting:document-templates:open-original',
    request: documentTemplateOpenOriginalRequestSchema,
  }),
  setFieldKind: defineChannel<void>()({
    name: 'accounting:document-templates:set-field-kind',
    request: documentTemplateSetFieldKindRequestSchema,
  }),
  previewComputations: defineChannel<ComputationPreviewDto>()({
    name: 'accounting:document-templates:preview-computations',
    request: z.strictObject({ templateId: identifierSchema, values: generationValuesSchema }),
  }),
  setFieldCase: defineChannel<void>()({
    name: 'accounting:document-templates:set-field-case',
    request: documentTemplateSetFieldCaseRequestSchema,
  }),
  inflect: defineChannel<readonly InflectedValueDto[]>()({
    name: 'accounting:document-templates:inflect',
    request: documentTemplateInflectRequestSchema,
  }),
  createRole: defineChannel<TemplateRoleDto>()({
    name: 'accounting:document-templates:create-role',
    request: documentTemplateCreateRoleRequestSchema,
  }),
  renameRole: defineChannel<void>()({
    name: 'accounting:document-templates:rename-role',
    request: documentTemplateRenameRoleRequestSchema,
  }),
  deleteRole: defineChannel<void>()({
    name: 'accounting:document-templates:delete-role',
    request: documentTemplateDeleteRoleRequestSchema,
  }),
  autofill: defineChannel<TemplateAutofillDto>()({
    name: 'accounting:document-templates:autofill',
    request: z.strictObject({ templateId: identifierSchema, documentId: identifierSchema }),
  }),
  serviceValues: defineChannel<ServiceValuesDto>()({
    name: 'accounting:document-templates:service-values',
    request: z.strictObject({
      dates: z.array(z.string().refine(isValidCalendarDate).nullable()).min(1).max(200),
    }),
  }),
} as const;

/** The `generatedDocuments` namespace of `AccountingApi`. */
export const generatedDocumentsChannels = {
  generate: defineChannel<{ readonly id: string; readonly fileName: string }>()({
    name: 'accounting:generated-documents:generate',
    request: generatedDocumentGenerateRequestSchema,
  }),
  list: defineChannel<{
    readonly items: readonly GeneratedDocumentSummaryDto[];
    readonly total: number;
  }>()({
    name: 'accounting:generated-documents:list',
    request: generatedDocumentListRequestSchema,
  }),
  getValues: defineChannel<GeneratedDocumentValuesDto>()({
    name: 'accounting:generated-documents:get-values',
    request: generatedDocumentGetValuesRequestSchema,
  }),
  rename: defineChannel<void>()({
    name: 'accounting:generated-documents:rename',
    request: generatedDocumentRenameRequestSchema,
  }),
  link: defineChannel<void>()({
    name: 'accounting:generated-documents:link',
    request: generatedDocumentLinkRequestSchema,
  }),
  unlink: defineChannel<void>()({
    name: 'accounting:generated-documents:unlink',
    request: generatedDocumentUnlinkRequestSchema,
  }),
  delete: defineChannel<void>()({
    name: 'accounting:generated-documents:delete',
    request: generatedDocumentDeleteRequestSchema,
  }),
  open: defineChannel<OpenReadOnlyCopyOutcomeDto>()({
    name: 'accounting:generated-documents:open',
    request: generatedDocumentOpenRequestSchema,
  }),
  saveAs: defineChannel<{ readonly status: 'SAVED' | 'CANCELLED' }>()({
    name: 'accounting:generated-documents:save-as',
    request: generatedDocumentSaveAsRequestSchema,
  }),
} as const;
