import type { OperationTypeDto } from '../../../shared/operation-types/contract';

/**
 * §8.2.1: the fork offers active types that bring property in. The rule belongs to this screen,
 * not to the operation-types feature, which serves the same catalog to every consumer.
 */
export function incomingOperationTypes(
  types: readonly OperationTypeDto[],
): readonly OperationTypeDto[] {
  return types.filter((type) => type.isActive && type.primitive === 'INCOMING');
}

/**
 * The authoritative rule lives in `PostOperation`; this repeats it for fast feedback,
 * so the screen does not create a card and only then discover a refusal it could already see.
 */
export function canPostInitialBalance({
  operationType,
  documentId,
}: {
  readonly operationType: OperationTypeDto | null;
  readonly documentId: string;
}): boolean {
  if (operationType === null) {
    return false;
  }
  if (!operationType.basisDocuments.some((rule) => rule.required)) {
    return true;
  }
  return documentId !== '' && operationType.basisDocuments.length > 0;
}
