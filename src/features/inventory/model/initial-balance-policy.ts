import type { OperationTypeDto } from '../../../shared/operation-types/contract';
import { hasRequiredBasisDocuments, type BasisDocumentChoice } from '../../documents';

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
  basisDocuments,
}: {
  readonly operationType: OperationTypeDto | null;
  readonly basisDocuments: BasisDocumentChoice;
}): boolean {
  return (
    operationType !== null &&
    hasRequiredBasisDocuments(
      operationType.basisDocuments,
      basisDocuments,
      operationType.basisDocumentGroups,
    )
  );
}
