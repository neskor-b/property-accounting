import type { OperationDraft } from '../../domain/operations/operations';
import { err, ok, type Result } from '../../domain/result';
import type { OperationFailure } from './failures';
import type { OperationRecord, OperationReferenceKind, ReferenceState } from './ports';

type Reference = { readonly kind: OperationReferenceKind; readonly id: string };

type InactiveKind = Extract<OperationFailure, { code: 'REFERENCE_INACTIVE' }>['referenceType'];

const inactiveMessages: Readonly<Record<InactiveKind, string>> = {
  INVENTORY_ITEM: 'Картку майна заархівовано',
  LOCATION: 'Місце зберігання деактивовано',
  RESPONSIBLE_PERSON: 'Відповідальну особу деактивовано',
};

/** The refusal for a reference that does not exist, shared by every check of an operation. */
export function referenceNotFound(reference: Reference): OperationFailure {
  return {
    code: 'REFERENCE_NOT_FOUND',
    message: 'Пов’язаний запис не знайдено',
    referenceType: reference.kind,
    referenceId: reference.id,
  };
}

function referenceInactive(kind: InactiveKind, id: string): OperationFailure {
  return {
    code: 'REFERENCE_INACTIVE',
    message: inactiveMessages[kind],
    referenceType: kind,
    referenceId: id,
  };
}

/**
 * A newly chosen inventory item, location or person must be active; a value the operation already
 * had is accepted even if deactivated since (decision 52). A missing reference or document is
 * refused. References are checked in a fixed order — inventory items by id, then source and
 * destination (location before person), then basis documents by id — and the first failure is
 * returned.
 */
export function checkOperationReferences(input: {
  readonly state: (reference: {
    readonly kind: OperationReferenceKind;
    readonly id: string;
  }) => ReferenceState;
  readonly draft: OperationDraft;
  readonly previous: OperationRecord | null;
}): Result<void, OperationFailure> {
  const { state, draft, previous } = input;
  const selectable = (
    kind: InactiveKind,
    id: string,
    retained: boolean,
  ): Result<void, OperationFailure> => {
    const current = state({ kind, id });
    if (current === 'MISSING') return err(referenceNotFound({ kind, id }));
    if (!retained && current === 'INACTIVE') return err(referenceInactive(kind, id));
    return ok(undefined);
  };

  const inventoryItemIds = [...new Set(draft.lines.map((line) => line.inventoryItemId))].sort();
  for (const inventoryItemId of inventoryItemIds) {
    const retained =
      previous?.lines.some((line) => line.inventoryItemId === inventoryItemId) ?? false;
    const checked = selectable('INVENTORY_ITEM', inventoryItemId, retained);
    if (!checked.ok) return checked;
  }

  const holderSlots = [
    { proposed: draft.source, retained: previous?.source ?? null },
    { proposed: draft.destination, retained: previous?.destination ?? null },
  ];
  for (const { proposed, retained } of holderSlots) {
    if (proposed === null) continue;
    const location = selectable(
      'LOCATION',
      proposed.locationId,
      retained?.locationId === proposed.locationId,
    );
    if (!location.ok) return location;
    if (proposed.personId === null) continue;
    const person = selectable(
      'RESPONSIBLE_PERSON',
      proposed.personId,
      retained?.personId === proposed.personId,
    );
    if (!person.ok) return person;
  }

  // A document has no activity of its own: only its existence matters.
  for (const documentId of [...draft.basisDocumentIds].sort()) {
    const document = { kind: 'DOCUMENT', id: documentId } as const;
    if (state(document) === 'MISSING') return err(referenceNotFound(document));
  }

  return ok(undefined);
}
