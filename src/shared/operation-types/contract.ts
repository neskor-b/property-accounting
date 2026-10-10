import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';
import { movementPrimitiveSchema, type MovementPrimitive } from '../operations/movement';

/** A configurable operation type: a name bound to one of the five movement mechanisms. */
export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly allowedDocumentTypeIds: readonly string[];
  readonly isActive: boolean;
  readonly updatedAt: string;
};

const operationTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  primitive: movementPrimitiveSchema,
  basisDocumentRequired: z.boolean(),
});
const operationTypeRenameRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  name: z.string().trim().min(1),
});
const operationTypeBasisDocumentRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  required: z.boolean(),
});
const operationTypeAllowedDocumentTypesRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  documentTypeIds: z.array(identifierSchema),
});
const operationTypeDeactivateRequestSchema = z.strictObject({ operationTypeId: identifierSchema });

/** A new type: its primitive is chosen once and never changes. */
export type OperationTypeCreateRequest = z.infer<typeof operationTypeCreateRequestSchema>;
/** The document types an operation of this type may rest on; replaces the whole list. */
export type OperationTypeAllowedDocumentTypesRequest = z.infer<
  typeof operationTypeAllowedDocumentTypesRequestSchema
>;

/** The `operationTypes` namespace of `AccountingApi`. */
export const operationTypesChannels = {
  list: defineChannel<readonly OperationTypeDto[]>()({
    name: 'accounting:operation-types:list',
    request: z.strictObject({ includeInactive: z.boolean().optional() }),
  }),
  create: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:create',
    request: operationTypeCreateRequestSchema,
  }),
  rename: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:rename',
    request: operationTypeRenameRequestSchema,
  }),
  setBasisDocumentRequired: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:set-basis-document-required',
    request: operationTypeBasisDocumentRequestSchema,
  }),
  setAllowedDocumentTypes: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:set-allowed-document-types',
    request: operationTypeAllowedDocumentTypesRequestSchema,
  }),
  deactivate: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:deactivate',
    request: operationTypeDeactivateRequestSchema,
  }),
} as const;
