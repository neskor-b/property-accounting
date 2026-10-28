import { maxBasisDocumentTypes } from '../../../shared/operation-types/basis-document-policy';
import { z } from 'zod';
import { movementPrimitiveSchema } from '../../../shared/operations/movement';

/** The name field of the card and of the create window. */
export const operationTypeNameSchema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
});

export type OperationTypeNameValues = z.infer<typeof operationTypeNameSchema>;

/** The basis list as the editor holds it; the backend checks every rule again. */
export const operationTypeBasisDocumentsSchema = z.object({
  basisDocuments: z
    .array(z.object({ documentTypeId: z.string(), required: z.boolean() }))
    .max(maxBasisDocumentTypes, `Не більше ${maxBasisDocumentTypes} типів документів-підстав`),
});

export type OperationTypeBasisDocumentsValues = z.infer<typeof operationTypeBasisDocumentsSchema>;

/** The create window: a name, a mechanism chosen once, and the basis list. */
export const operationTypeCreateSchema = operationTypeNameSchema.extend({
  primitive: movementPrimitiveSchema,
  ...operationTypeBasisDocumentsSchema.shape,
});

export type OperationTypeCreateValues = z.infer<typeof operationTypeCreateSchema>;
