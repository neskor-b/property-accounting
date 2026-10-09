import type { DocumentTypeStatusDto } from '../../../shared/document-types/contract';

export function sortedStatusRoute(
  route: readonly DocumentTypeStatusDto[],
): readonly DocumentTypeStatusDto[] {
  return [...route].sort((first, second) => first.sortOrder - second.sortOrder);
}

/**
 * A new document may only enter an active status. `SqliteDocumentRepository.validateStatus`
 * accepts a deactivated one only for a document that already carries it (specification §5.5), so a
 * field offering it here would build a form whose save is refused for a reason the user cannot see.
 */
export function selectableStatuses(
  route: readonly DocumentTypeStatusDto[],
): readonly DocumentTypeStatusDto[] {
  return sortedStatusRoute(route).filter((status) => status.statusIsActive);
}

// '' means "this route offers nothing" — the same sentinel every form schema here already uses.
export function initialStatusId(route: readonly DocumentTypeStatusDto[]): string {
  return selectableStatuses(route)[0]?.statusId ?? '';
}

/**
 * The form owns the user's explicit choice; the effective status is derived during render. That is
 * what keeps the route's default from becoming a second copy of a value the configuration already
 * decides (renderer rules §1) — and what makes changing the document type correct without an
 * effect: a status belonging to the previous type simply stops being selectable.
 */
export function effectiveStatusId(
  chosenStatusId: string,
  route: readonly DocumentTypeStatusDto[],
): string {
  const selectable = selectableStatuses(route);
  return selectable.some((status) => status.statusId === chosenStatusId)
    ? chosenStatusId
    : initialStatusId(route);
}
