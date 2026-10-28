import { z } from 'zod';
import type {
  DocumentTypeCreateRequest,
  DocumentTypeDto,
  DocumentTypeStatusDto,
  DocumentTypeUpdateRequest,
} from '../../../shared/document-types/contract';
import { documentTypeNameSchema, documentTypeRequirementsSchema } from './document-type-forms';

/**
 * The whole editable state of the document type card in one form: name, basis flag, required
 * fields and the status route with each step's finality. The backend checks every rule again.
 */
export const documentTypeCardSchema = documentTypeNameSchema.extend({
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
  steps: z
    .array(
      z.object({
        statusId: z.string(),
        statusName: z.string(),
        statusIsActive: z.boolean(),
        isFinal: z.boolean(),
      }),
    )
    .min(1, 'Тип документа без жодного статусу зберегти не можна'),
});

export type DocumentTypeCardValues = z.infer<typeof documentTypeCardSchema>;

/** The stored type and route as form values. */
export function documentTypeCardValues(
  documentType: DocumentTypeDto,
  statuses: readonly DocumentTypeStatusDto[],
): DocumentTypeCardValues {
  return {
    name: documentType.name,
    causesMovement: documentType.causesMovement,
    requirements: {
      requiresNumber: documentType.requiresNumber,
      requiresDocumentDate: documentType.requiresDocumentDate,
      requiresRegister: documentType.requiresRegister,
      requiresRegisterEntryNumber: documentType.requiresRegisterEntryNumber,
    },
    steps: statuses.map((step) => ({
      statusId: step.statusId,
      statusName: step.statusName,
      statusIsActive: step.statusIsActive,
      isFinal: step.isFinal,
    })),
  };
}

/** A new type's starting values: a basis document with every requisite required, no route yet. */
export const documentTypeCreateDefaults: DocumentTypeCardValues = {
  name: '',
  causesMovement: true,
  requirements: {
    requiresNumber: true,
    requiresDocumentDate: true,
    requiresRegister: true,
    requiresRegisterEntryNumber: true,
  },
  steps: [],
};

/** The values of a new type as the create command, route included. */
export function documentTypeCreateRequest(
  values: DocumentTypeCardValues,
): DocumentTypeCreateRequest {
  return {
    name: values.name,
    causesMovement: values.causesMovement,
    requirements: values.requirements,
    statusIds: values.steps.map((step) => step.statusId),
    finalStatusIds: values.steps.filter((step) => step.isFinal).map((step) => step.statusId),
  };
}

/** The card's values as the one update command; display-only step fields stay behind. */
export function documentTypeUpdateRequest(
  documentTypeId: string,
  values: DocumentTypeCardValues,
): DocumentTypeUpdateRequest {
  return {
    documentTypeId,
    name: values.name,
    causesMovement: values.causesMovement,
    requirements: values.requirements,
    statusIds: values.steps.map((step) => step.statusId),
    finalStatusIds: values.steps.filter((step) => step.isFinal).map((step) => step.statusId),
  };
}

/** The card field a refused save points at, or `null` for a toast. */
export function documentTypeCardFailureField(
  code: string,
): 'name' | 'causesMovement' | 'steps' | null {
  switch (code) {
    case 'DOCUMENT_TYPE_NAME_REQUIRED':
    case 'DOCUMENT_TYPE_NAME_TAKEN':
      return 'name';
    case 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED':
      return 'causesMovement';
    case 'STATUS_ROUTE_REQUIRED':
    case 'DUPLICATE_STATUS_CONFIGURATION':
    case 'STATUS_CONFIGURATION_NOT_FOUND':
    case 'STATUS_CONFIGURATION_IN_USE':
      return 'steps';
    default:
      return null;
  }
}
