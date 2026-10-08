import { z } from 'zod';
import { isValidCalendarDate } from '../domain/calendar-date';

const identifierSchema = z.string().min(1);
const optionalTextSchema = z.string().nullable();
const pageLimitSchema = z.number().int().positive().max(200).optional();
const pageOffsetSchema = z.number().int().nonnegative().optional();

const holderSchema = z.strictObject({
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});

const operationLineSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  quantityMilli: z.int().positive().max(1_000_000_000_000),
  servedSince: z.string().refine(isValidCalendarDate).nullable(),
});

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
export const responsiblePersonAttributeListRequestSchema = z.strictObject({});
export const responsiblePersonAttributeCreateRequestSchema = z.strictObject({ name: z.string() });
export const responsiblePersonAttributeRenameRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
});
export const responsiblePersonAttributeSetShownInTableRequestSchema = z.strictObject({
  id: identifierSchema,
  shown: z.boolean(),
});
export const responsiblePersonAttributeActivateRequestSchema = z.strictObject({
  id: identifierSchema,
});
export const responsiblePersonAttributeDeactivateRequestSchema = z.strictObject({
  id: identifierSchema,
});
export const responsiblePersonAttributeDeleteRequestSchema = z.strictObject({
  id: identifierSchema,
});
export const responsiblePersonListRequestSchema = z.strictObject({
  includeInactive: z.boolean().optional(),
});
const personGenderSchema = z.enum(['MASCULINE', 'FEMININE']).nullable();
const attributeValuesSchema = z.record(identifierSchema, z.string());
export const responsiblePersonCreateRequestSchema = z.strictObject({
  name: z.string(),
  gender: personGenderSchema,
  attributeValues: attributeValuesSchema,
  locationIds: z.array(identifierSchema).max(500),
});
export const responsiblePersonUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
  gender: personGenderSchema,
  attributeValues: attributeValuesSchema,
  locationIds: z.array(identifierSchema).max(500),
});
export const locationUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
  personIds: z.array(identifierSchema).max(500),
});
export type LocationUpdateRequest = z.infer<typeof locationUpdateRequestSchema>;
export type ResponsiblePersonCreateRequest = z.infer<typeof responsiblePersonCreateRequestSchema>;
export type ResponsiblePersonUpdateRequest = z.infer<typeof responsiblePersonUpdateRequestSchema>;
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

export const operationPostRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  state: z.enum(['DRAFT', 'POSTED']),
  operationDate: z.string(),
  note: optionalTextSchema,
  documentId: identifierSchema.nullable(),
  source: holderSchema.nullable(),
  destination: holderSchema.nullable(),
  lines: z.array(operationLineSchema).min(1),
});

export const operationUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: operationPostRequestSchema,
});

export const operationBasisDocumentRequestSchema = z.strictObject({
  operationId: identifierSchema,
  documentId: identifierSchema,
});

// There is deliberately no search string: an operation has no number or name of its own
// to be searched by (§8.3). The state is three-valued — the journal is the only place where
// a draft is visible, so «all» is the default, not «posted».
export const operationJournalRequestSchema = z.strictObject({
  operationTypeId: identifierSchema.optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  state: z.enum(['DRAFT', 'POSTED', 'ALL']).optional(),
  editedOnly: z.boolean().optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
});

// The limit on the number of numbers is the same page limit as in other reads:
// the wizard shows availability for the rows of one operation, not for the whole catalog.
export const operationAvailableBalancesRequestSchema = z.strictObject({
  inventoryItemIds: z.array(identifierSchema).max(200),
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});

export const operationSourcePeopleRequestSchema = z.strictObject({ locationId: identifierSchema });

export const operationTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  primitive: movementPrimitiveSchema,
  basisDocumentRequired: z.boolean(),
});

export const operationTypeRenameRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  name: z.string().trim().min(1),
});

export const operationTypeBasisDocumentRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  required: z.boolean(),
});

export const operationTypeDeactivateRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
});

export const operationTypeListRequestSchema = z.strictObject({
  includeInactive: z.boolean().optional(),
});

export const documentSearchRequestSchema = z.strictObject({
  query: z.string(),
  // The same limit and the same reason as in `inventorySearchRequestSchema`.
  ids: z.array(identifierSchema).max(200).optional(),
  // A set, never a single id: the basis-document field narrows to every type in an operation
  // type's allowed list (§8.2.1). `undefined` means "no type filter"; `[]` means "no document
  // qualifies", which is exactly what an empty allowed list means in PostOperation.
  documentTypeIds: z.array(identifierSchema).optional(),
  statusId: identifierSchema.optional(),
  registerId: identifierSchema.optional(),
  linkedToInventory: z.literal(true).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  completion: z.enum(['UNFINISHED', 'FINAL']).optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
});

/**
 * Requisites and registration. Editing a document goes through this shape and nothing
 * wider: status and the signature flag travel on their own channels, so the update
 * channel cannot express a change to either.
 */
const documentDetailsShape = {
  documentTypeId: identifierSchema,
  number: optionalTextSchema,
  documentDate: optionalTextSchema,
  registerId: identifierSchema.nullable(),
  registerEntryNumber: optionalTextSchema,
  registeredOn: optionalTextSchema,
  note: optionalTextSchema,
};

export const documentDetailsRequestSchema = z.strictObject(documentDetailsShape);

export const documentCreateRequestSchema = z.strictObject({
  ...documentDetailsShape,
  statusId: identifierSchema,
  isSigned: z.boolean(),
});

export const documentUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: documentDetailsRequestSchema,
});

export const documentStatusRequestSchema = z.strictObject({
  id: identifierSchema,
  statusId: identifierSchema,
});

export const documentLinkRequestSchema = z.strictObject({
  sourceDocumentId: identifierSchema,
  targetDocumentId: identifierSchema,
});

export const referenceKindSchema = z.enum([
  'LOCATION',
  'RESPONSIBLE_PERSON',
  'STATUS',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_CATEGORY',
]);

export const referenceListRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  includeInactive: z.boolean().optional(),
});

export const referenceCreateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  name: z.string(),
});

export const referenceUpdateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
  name: z.string(),
});

export const referenceDeactivateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
});

export const documentTypeStatusesRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  includeInactive: z.boolean().optional(),
});

export const documentTypeStatusFinalityRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusId: identifierSchema,
  isFinal: z.boolean(),
});

const documentTypeRequirementsSchema = z.strictObject({
  requiresNumber: z.boolean(),
  requiresDocumentDate: z.boolean(),
  requiresRegister: z.boolean(),
  requiresRegisterEntryNumber: z.boolean(),
});

export const documentTypeListRequestSchema = z.strictObject({
  includeInactive: z.boolean().optional(),
});

export const documentTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
});

export const documentTypeRenameRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  name: z.string().trim().min(1),
});

export const documentTypeRequiredFieldsRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  requirements: documentTypeRequirementsSchema,
});

export const documentTypeCausesMovementRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  causesMovement: z.boolean(),
});

export const documentTypeStatusRouteRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusIds: z.array(identifierSchema).min(1),
});

export const documentTypeDeactivateRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
});

export const documentDeleteRequestSchema = z.strictObject({ id: identifierSchema });

export const documentSignedRequestSchema = z.strictObject({
  id: identifierSchema,
  isSigned: z.boolean(),
});

/**
 * A coarse fence against an absurd payload, not a business rule: the authoritative limits
 * 24 and 6 live in the domain and are returned as typed codes.
 */
export const recordTagsRequestSchema = z.strictObject({
  id: identifierSchema,
  labels: z.array(z.string().max(200)).max(64),
});

export const operationTypeAllowedDocumentTypesRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  documentTypeIds: z.array(identifierSchema),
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
export type OperationPostRequest = z.infer<typeof operationPostRequestSchema>;
export type OperationUpdateRequest = z.infer<typeof operationUpdateRequestSchema>;
export type OperationBasisDocumentRequest = z.infer<typeof operationBasisDocumentRequestSchema>;
export type OperationJournalRequest = z.infer<typeof operationJournalRequestSchema>;
export type OperationAvailableBalancesRequest = z.infer<
  typeof operationAvailableBalancesRequestSchema
>;
export type OperationSourcePeopleRequest = z.infer<typeof operationSourcePeopleRequestSchema>;
export type MovementPrimitive = z.infer<typeof movementPrimitiveSchema>;
export type OperationTypeCreateRequest = z.infer<typeof operationTypeCreateRequestSchema>;
export type OperationTypeRenameRequest = z.infer<typeof operationTypeRenameRequestSchema>;
export type OperationTypeBasisDocumentRequest = z.infer<
  typeof operationTypeBasisDocumentRequestSchema
>;
export type OperationTypeListRequest = z.infer<typeof operationTypeListRequestSchema>;
export type DocumentSearchRequest = z.infer<typeof documentSearchRequestSchema>;
export type DocumentDetailsRequest = z.infer<typeof documentDetailsRequestSchema>;
export type DocumentCreateRequest = z.infer<typeof documentCreateRequestSchema>;
export type DocumentUpdateRequest = z.infer<typeof documentUpdateRequestSchema>;
export type DocumentStatusRequest = z.infer<typeof documentStatusRequestSchema>;
export type DocumentLinkRequest = z.infer<typeof documentLinkRequestSchema>;
export type ReferenceKind = z.infer<typeof referenceKindSchema>;
export type ReferenceListRequest = z.infer<typeof referenceListRequestSchema>;
export type ReferenceCreateRequest = z.infer<typeof referenceCreateRequestSchema>;
export type ReferenceUpdateRequest = z.infer<typeof referenceUpdateRequestSchema>;
export type ReferenceDeactivateRequest = z.infer<typeof referenceDeactivateRequestSchema>;
export type DocumentTypeStatusesRequest = z.infer<typeof documentTypeStatusesRequestSchema>;
export type DocumentTypeStatusFinalityRequest = z.infer<
  typeof documentTypeStatusFinalityRequestSchema
>;
export type DocumentTypeListRequest = z.infer<typeof documentTypeListRequestSchema>;
export type DocumentTypeCreateRequest = z.infer<typeof documentTypeCreateRequestSchema>;
export type DocumentTypeRenameRequest = z.infer<typeof documentTypeRenameRequestSchema>;
export type DocumentTypeRequiredFieldsRequest = z.infer<
  typeof documentTypeRequiredFieldsRequestSchema
>;
export type DocumentTypeCausesMovementRequest = z.infer<
  typeof documentTypeCausesMovementRequestSchema
>;
export type DocumentTypeStatusRouteRequest = z.infer<typeof documentTypeStatusRouteRequestSchema>;
export type DocumentTypeDeactivateRequest = z.infer<typeof documentTypeDeactivateRequestSchema>;
export type DocumentDeleteRequest = z.infer<typeof documentDeleteRequestSchema>;
export type DocumentSignedRequest = z.infer<typeof documentSignedRequestSchema>;
export type RecordTagsRequest = z.infer<typeof recordTagsRequestSchema>;
export type OperationTypeAllowedDocumentTypesRequest = z.infer<
  typeof operationTypeAllowedDocumentTypesRequestSchema
>;
export type DataCreateDatabaseRequest = z.infer<typeof dataCreateDatabaseRequestSchema>;
