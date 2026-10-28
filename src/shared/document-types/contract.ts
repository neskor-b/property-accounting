import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

/** A configurable document type with the fields a document of it must fill in. */
export type DocumentTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

/** One step of a document type's status route. */
export type DocumentTypeStatusDto = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusIsActive: boolean;
  readonly sortOrder: number;
  readonly isFinal: boolean;
};

const documentTypeRequirementsSchema = z.strictObject({
  requiresNumber: z.boolean(),
  requiresDocumentDate: z.boolean(),
  requiresRegister: z.boolean(),
  requiresRegisterEntryNumber: z.boolean(),
});
const documentTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
  statusIds: z.array(identifierSchema).min(1).optional(),
  finalStatusIds: z.array(identifierSchema).optional(),
});
const documentTypeRenameRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  name: z.string().trim().min(1),
});
const documentTypeRequiredFieldsRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  requirements: documentTypeRequirementsSchema,
});
const documentTypeCausesMovementRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  causesMovement: z.boolean(),
});
const documentTypeStatusesRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  includeInactive: z.boolean().optional(),
});
const documentTypeStatusRouteRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusIds: z.array(identifierSchema).min(1),
});
const documentTypeStatusFinalityRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusId: identifierSchema,
  isFinal: z.boolean(),
});
const documentTypeDeactivateRequestSchema = z.strictObject({ documentTypeId: identifierSchema });
const documentTypeUpdateRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  name: z.string().trim().min(1),
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
  statusIds: z.array(identifierSchema).min(1),
  finalStatusIds: z.array(identifierSchema),
});

/**
 * A new type, optionally with its status route in order and the route's final steps, created in
 * one transaction. Without `statusIds` the type starts with no route.
 */
export type DocumentTypeCreateRequest = z.infer<typeof documentTypeCreateRequestSchema>;
export type DocumentTypeRenameRequest = z.infer<typeof documentTypeRenameRequestSchema>;
export type DocumentTypeRequiredFieldsRequest = z.infer<
  typeof documentTypeRequiredFieldsRequestSchema
>;
export type DocumentTypeCausesMovementRequest = z.infer<
  typeof documentTypeCausesMovementRequestSchema
>;
export type DocumentTypeStatusesRequest = z.infer<typeof documentTypeStatusesRequestSchema>;
/** The whole new route, in order: it replaces the current one. */
export type DocumentTypeStatusRouteRequest = z.infer<typeof documentTypeStatusRouteRequestSchema>;
export type DocumentTypeStatusFinalityRequest = z.infer<
  typeof documentTypeStatusFinalityRequestSchema
>;
export type DocumentTypeDeactivateRequest = z.infer<typeof documentTypeDeactivateRequestSchema>;
/**
 * The whole editable state of a document type card, saved at once: name, basis flag, required
 * fields, the route in order and which of its steps are final. `finalStatusIds` lists route steps.
 */
export type DocumentTypeUpdateRequest = z.infer<typeof documentTypeUpdateRequestSchema>;

/** The stored type and its stored route after a card update. */
export type DocumentTypeUpdateResult = {
  readonly documentType: DocumentTypeDto;
  readonly statuses: readonly DocumentTypeStatusDto[];
};

/** The `documentTypes` namespace of `AccountingApi`. */
export const documentTypesChannels = {
  list: defineChannel<readonly DocumentTypeDto[]>()({
    name: 'accounting:document-types:list',
    request: z.strictObject({ includeInactive: z.boolean().optional() }),
  }),
  create: defineChannel<DocumentTypeDto>()({
    name: 'accounting:document-types:create',
    request: documentTypeCreateRequestSchema,
  }),
  rename: defineChannel<DocumentTypeDto>()({
    name: 'accounting:document-types:rename',
    request: documentTypeRenameRequestSchema,
  }),
  setRequiredFields: defineChannel<DocumentTypeDto>()({
    name: 'accounting:document-types:set-required-fields',
    request: documentTypeRequiredFieldsRequestSchema,
  }),
  setCausesMovement: defineChannel<DocumentTypeDto>()({
    name: 'accounting:document-types:set-causes-movement',
    request: documentTypeCausesMovementRequestSchema,
  }),
  listStatuses: defineChannel<readonly DocumentTypeStatusDto[]>()({
    name: 'accounting:document-types:list-statuses',
    request: documentTypeStatusesRequestSchema,
  }),
  setStatusRoute: defineChannel<readonly DocumentTypeStatusDto[]>()({
    name: 'accounting:document-types:set-status-route',
    request: documentTypeStatusRouteRequestSchema,
  }),
  setStatusFinality: defineChannel<DocumentTypeStatusDto>()({
    name: 'accounting:document-types:set-status-finality',
    request: documentTypeStatusFinalityRequestSchema,
  }),
  update: defineChannel<DocumentTypeUpdateResult>()({
    name: 'accounting:document-types:update',
    request: documentTypeUpdateRequestSchema,
  }),
  deactivate: defineChannel<DocumentTypeDto>()({
    name: 'accounting:document-types:deactivate',
    request: documentTypeDeactivateRequestSchema,
  }),
} as const;
