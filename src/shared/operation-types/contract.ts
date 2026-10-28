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

/** One required alternative field and the document types that may satisfy it. */
export type OperationTypeBasisDocumentGroupDto = {
  readonly id: string;
  readonly name: string;
  readonly documentTypes: readonly Omit<OperationTypeBasisDocumentDto, 'required'>[];
};
/** A replacement alternative requirement; ids remain stable across edits. */
export type BasisDocumentGroupRule = {
  readonly id: string;
  readonly name: string;
  readonly documentTypeIds: readonly string[];
};

/** A configurable operation type: a name bound to one of the five movement mechanisms. */
export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocuments: readonly OperationTypeBasisDocumentDto[];
  readonly basisDocumentGroups: readonly OperationTypeBasisDocumentGroupDto[];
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
const basisDocumentGroupsSchema = z
  .array(
    z.strictObject({
      id: identifierSchema.regex(/^[a-zA-Z0-9_-]+$/),
      name: z.string().trim().min(1).max(200),
      documentTypeIds: z.array(identifierSchema).min(2).max(maxBasisDocumentTypes),
    }),
  )
  .max(25);
const validConfiguration = (input: {
  basisDocuments: readonly { documentTypeId: string }[];
  basisDocumentGroups?: readonly BasisDocumentGroupRule[];
}): boolean => {
  const groups = input.basisDocumentGroups ?? [];
  const ids = [
    ...input.basisDocuments.map((rule) => rule.documentTypeId),
    ...groups.flatMap((group) => group.documentTypeIds),
  ];
  return (
    ids.length <= maxBasisDocumentTypes &&
    new Set(ids).size === ids.length &&
    new Set(groups.map((group) => group.id)).size === groups.length
  );
};
const operationTypeCreateRequestSchema = z
  .strictObject({
    name: z.string().trim().min(1),
    primitive: movementPrimitiveSchema,
    basisDocuments: basisDocumentRulesSchema,
    basisDocumentGroups: basisDocumentGroupsSchema.optional(),
  })
  .refine(validConfiguration, 'Тип документа або перелік повторюється чи перевищено ліміт підстав');
const operationTypeRenameRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  name: z.string().trim().min(1),
});
const operationTypeBasisDocumentsRequestSchema = z
  .strictObject({
    operationTypeId: identifierSchema,
    basisDocuments: basisDocumentRulesSchema,
    basisDocumentGroups: basisDocumentGroupsSchema.optional(),
  })
  .refine(validConfiguration, 'Тип документа або перелік повторюється чи перевищено ліміт підстав');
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
