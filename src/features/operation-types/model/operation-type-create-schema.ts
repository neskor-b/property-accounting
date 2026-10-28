import { maxBasisDocumentTypes } from '../../../shared/operation-types/basis-document-policy';
import { z } from 'zod';
import { movementPrimitiveSchema } from '../../../shared/operations/movement';

/** The name field of the card and of the create window. */
export const operationTypeNameSchema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
});

export type OperationTypeNameValues = z.infer<typeof operationTypeNameSchema>;

/** The basis list as the editor holds it; the backend checks every rule again. */
const basisConfigurationShape = {
  basisDocumentGroups: z
    .array(
      z.object({
        id: z.string().regex(/^[a-zA-Z0-9_-]+$/),
        name: z.string().trim().min(1, 'Вкажіть назву поля').max(200, 'Не більше 200 символів'),
        documentTypeIds: z
          .array(z.string())
          .min(2, 'Оберіть щонайменше два типи документа')
          .max(maxBasisDocumentTypes),
      }),
    )
    .max(25),
  basisDocuments: z
    .array(z.object({ documentTypeId: z.string(), required: z.boolean() }))
    .max(maxBasisDocumentTypes, `Не більше ${maxBasisDocumentTypes} типів документів-підстав`),
};

function uniqueBasisTypes(values: {
  basisDocuments: readonly { documentTypeId: string }[];
  basisDocumentGroups: readonly { id: string; documentTypeIds: readonly string[] }[];
}): boolean {
  const ids = [
    ...values.basisDocuments.map((rule) => rule.documentTypeId),
    ...values.basisDocumentGroups.flatMap((group) => group.documentTypeIds),
  ];
  return (
    ids.length <= maxBasisDocumentTypes &&
    new Set(ids).size === ids.length &&
    new Set(values.basisDocumentGroups.map((group) => group.id)).size ===
      values.basisDocumentGroups.length
  );
}

/** Both requirement sets are saved atomically; a document type belongs to one requirement. */
export const operationTypeBasisDocumentsSchema = z
  .object(basisConfigurationShape)
  .refine(uniqueBasisTypes, {
    path: ['basisDocuments'],
    message: 'Тип документа повторюється або перевищено межу 50 типів',
  });

export type OperationTypeBasisDocumentsValues = z.infer<typeof operationTypeBasisDocumentsSchema>;

/** The create window: a name, a mechanism chosen once, and the basis list. */
export const operationTypeCreateSchema = operationTypeNameSchema
  .extend({
    primitive: movementPrimitiveSchema,
    ...basisConfigurationShape,
  })
  .refine(uniqueBasisTypes, {
    path: ['basisDocuments'],
    message: 'Тип документа повторюється або перевищено межу 50 типів',
  });

export type OperationTypeCreateValues = z.infer<typeof operationTypeCreateSchema>;
