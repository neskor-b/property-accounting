import { maxBasisDocumentTypes } from './basis-document-policy';
import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';
import { movementPrimitiveSchema, type MovementPrimitive } from '../operations/movement';

/** One entry of a type's basis list, in basis order (spec «Порядок підстав»). */
export type OperationTypeBasisDocumentDto = {
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly documentTypeIsActive: boolean;
  readonly required: boolean;
};

/** A configurable operation type: a name bound to one of the five movement mechanisms. */
export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocuments: readonly OperationTypeBasisDocumentDto[];
  readonly isActive: boolean;
  readonly updatedAt: string;
};

const basisDocumentRulesSchema = z
  .array(z.strictObject({ documentTypeId: identifierSchema, required: z.boolean() }))
  .max(maxBasisDocumentTypes)
  .refine(
    (rules) => new Set(rules.map((rule) => rule.documentTypeId)).size === rules.length,
    'Тип документа повторюється',
  );
const operationTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  primitive: movementPrimitiveSchema,
  basisDocuments: basisDocumentRulesSchema,
});
const operationTypeRenameRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  name: z.string().trim().min(1),
});
const operationTypeBasisDocumentsRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  basisDocuments: basisDocumentRulesSchema,
});
const operationTypeDeactivateRequestSchema = z.strictObject({ operationTypeId: identifierSchema });

/** A new type: its primitive is chosen once and never changes. */
export type OperationTypeCreateRequest = z.infer<typeof operationTypeCreateRequestSchema>;
/** One basis-list rule: a document type and whether the type requires it. */
export type BasisDocumentRule = z.infer<typeof basisDocumentRulesSchema>[number];
/** Replaces the whole basis list of a type; the order of the rules is not significant. */
export type OperationTypeBasisDocumentsRequest = z.infer<
  typeof operationTypeBasisDocumentsRequestSchema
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
  setBasisDocuments: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:set-basis-documents',
    request: operationTypeBasisDocumentsRequestSchema,
  }),
  deactivate: defineChannel<OperationTypeDto>()({
    name: 'accounting:operation-types:deactivate',
    request: operationTypeDeactivateRequestSchema,
  }),
} as const;
