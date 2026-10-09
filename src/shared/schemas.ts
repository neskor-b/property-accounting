import { z } from 'zod';

/** A non-empty record id, as every request schema validates it. */
export const identifierSchema = z.string().min(1);
const optionalTextSchema = z.string().nullable();
const pageLimitSchema = z.number().int().positive().max(200).optional();
const pageOffsetSchema = z.number().int().nonnegative().optional();

export const movementPrimitiveSchema = z.enum([
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
  'COMMISSION',
  'DECOMMISSION',
]);

export const inventoryDocumentLinkRequestSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  documentId: identifierSchema,
});
export type InventoryDocumentLinkRequest = z.infer<typeof inventoryDocumentLinkRequestSchema>;

const serviceStateFilterSchema = z.enum(['STORED', 'PARTIAL', 'IN_SERVICE']);

export const inventorySearchRequestSchema = z.strictObject({
  query: z.string(),
  // The same limit as in `operationAvailableBalancesRequestSchema`: the operation wizard resolves
  // the labels of all its rows with one batch lookup by identifiers.
  ids: z.array(identifierSchema).max(200).optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
  bookId: identifierSchema.optional(),
  categoryId: identifierSchema.optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.nullable().optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  serviceState: serviceStateFilterSchema.optional(),
});

export const inventoryExportListRequestSchema = z.strictObject({
  query: z.string(),
  bookId: identifierSchema.optional(),
  categoryId: identifierSchema.optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  serviceState: serviceStateFilterSchema.optional(),
  holderScope: z.enum(['HOLDER', 'TOTAL']),
});

export const inventoryOpenExportRequestSchema = z.strictObject({
  filePath: z.string().min(1),
});

const inventoryDetailsRequestSchema = z.strictObject({
  inventoryNumber: z.string(),
  name: z.string(),
  unit: z.string(),
  unitPriceMinor: z.number().int().nonnegative().refine(Number.isSafeInteger),
  bookId: identifierSchema.nullable(),
  sheet: optionalTextSchema,
});

export const inventoryCreateRequestSchema = inventoryDetailsRequestSchema.extend({
  categoryId: identifierSchema.nullable(),
  attachedDocumentId: identifierSchema.nullable(),
});

const inventoryUpdateDetailsRequestSchema = inventoryDetailsRequestSchema.extend({
  categoryId: identifierSchema.nullable(),
});

export const inventoryUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: inventoryUpdateDetailsRequestSchema,
});

export const identifierRequestSchema = z.strictObject({ id: identifierSchema });

export const documentTemplateListRequestSchema = z.strictObject({});
export const documentTemplateGetRequestSchema = z.strictObject({ id: identifierSchema });
export const documentTemplateImportRequestSchema = z.strictObject({});
export const documentTemplateRenameRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
});
export const documentTemplateDeleteRequestSchema = z.strictObject({ id: identifierSchema });
export const documentTemplateOpenOriginalRequestSchema = z.strictObject({ id: identifierSchema });
export const templateFieldKindSchema = z.enum([
  'TEXT',
  'DATE',
  'RESPONSIBLE_PERSON',
  'LOCATION',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_NAME',
  'INVENTORY_NUMBER',
  'INVENTORY_UNIT',
  'INVENTORY_PRICE',
  'INVENTORY_CATEGORY',
  'INVENTORY_SERVICE_TERM',
  'PERSON_ATTRIBUTE',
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
export const documentTemplateSetFieldCaseRequestSchema = z.strictObject({
  id: identifierSchema,
  list: z.string().min(1).nullable(),
  name: z.string().min(1),
  grammaticalCase: grammaticalCaseSchema,
});
export const documentTemplateInflectRequestSchema = z.strictObject({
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
export const documentTemplateSetFieldKindRequestSchema = z
  .strictObject({
    id: identifierSchema,
    list: z.string().min(1).nullable(),
    name: z.string().min(1),
    kind: templateFieldKindSchema,
    attributeId: identifierSchema.nullable(),
    role: z
      .union([
        z.strictObject({ roleId: identifierSchema }),
        z.strictObject({ newRoleName: z.string() }),
      ])
      .nullable(),
  })
  .superRefine((request, context) => {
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
export const documentTemplateCreateRoleRequestSchema = z.strictObject({
  id: identifierSchema,
  list: z.string().min(1).nullable(),
  name: z.string(),
});
export const documentTemplateRenameRoleRequestSchema = z.strictObject({
  id: identifierSchema,
  roleId: identifierSchema,
  name: z.string(),
});
export const documentTemplateDeleteRoleRequestSchema = z.strictObject({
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
export const generatedDocumentGenerateRequestSchema = z.strictObject({
  templateId: identifierSchema,
  values: generationValuesSchema,
  title: z.string(),
  documentId: identifierSchema.nullable(),
});
export const generatedDocumentListRequestSchema = z.strictObject({
  query: z.string(),
  templateId: identifierSchema.optional(),
  documentId: identifierSchema.optional(),
  limit: z.number().int().positive().max(200),
  offset: z.number().int().nonnegative(),
});
export const generatedDocumentGetValuesRequestSchema = z.strictObject({ id: identifierSchema });
export const generatedDocumentRenameRequestSchema = z.strictObject({
  id: identifierSchema,
  title: z.string(),
});
export const generatedDocumentLinkRequestSchema = z.strictObject({
  id: identifierSchema,
  documentId: identifierSchema,
});
export const generatedDocumentUnlinkRequestSchema = z.strictObject({ id: identifierSchema });
export const generatedDocumentDeleteRequestSchema = z.strictObject({ id: identifierSchema });
export const generatedDocumentOpenRequestSchema = z.strictObject({ id: identifierSchema });
export const generatedDocumentSaveAsRequestSchema = z.strictObject({ id: identifierSchema });

/**
 * A coarse fence against an absurd payload, not a business rule: the authoritative limits
 * 24 and 6 live in the domain and are returned as typed codes.
 */
export const recordTagsRequestSchema = z.strictObject({
  id: identifierSchema,
  labels: z.array(z.string().max(200)).max(64),
});

export const dataCreateDatabaseRequestSchema = z.strictObject({
  createBackup: z.boolean(),
});

export type InventorySearchRequest = z.infer<typeof inventorySearchRequestSchema>;
export type InventoryExportListRequest = z.infer<typeof inventoryExportListRequestSchema>;
export type InventoryOpenExportRequest = z.infer<typeof inventoryOpenExportRequestSchema>;
export type InventoryCreateRequest = z.infer<typeof inventoryCreateRequestSchema>;
export type InventoryUpdateRequest = z.infer<typeof inventoryUpdateRequestSchema>;
export type IdentifierRequest = z.infer<typeof identifierRequestSchema>;
export type RecordTagsRequest = z.infer<typeof recordTagsRequestSchema>;
export type DataCreateDatabaseRequest = z.infer<typeof dataCreateDatabaseRequestSchema>;

export type MovementPrimitive = z.infer<typeof movementPrimitiveSchema>;
