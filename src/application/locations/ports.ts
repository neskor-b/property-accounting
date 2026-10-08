/** An entity's id and whether it may still be newly assigned. */
export type AssignableState = { readonly id: string; readonly isActive: boolean };

/** Writes a storage location's own row. */
export interface LocationWriter<Transaction> {
  rename(transaction: Transaction, input: { readonly id: string; readonly name: string }): void;
}

/**
 * Sole owner of the `location_person_assignments` pairs: the person card and the location card both
 * edit them, and neither may write the table through another port. Configuration, not accounting —
 * it never touches balances (decision 56). Its reads serve the checks inside a command's transaction.
 */
export interface LocationAssignmentWriter<Transaction> {
  /** Unknown ids are absent from the result. */
  listLocationStates(
    transaction: Transaction,
    input: { readonly ids: readonly string[] },
  ): readonly AssignableState[];
  /** Unknown ids are absent from the result. */
  listPersonStates(
    transaction: Transaction,
    input: { readonly ids: readonly string[] },
  ): readonly AssignableState[];
  listLocationIdsOfPerson(
    transaction: Transaction,
    input: { readonly personId: string },
  ): readonly string[];
  listPersonIdsOfLocation(
    transaction: Transaction,
    input: { readonly locationId: string },
  ): readonly string[];
  /** Makes the person's pairs exactly `locationIds`. */
  replaceLocationsOfPerson(
    transaction: Transaction,
    input: { readonly personId: string; readonly locationIds: readonly string[] },
  ): void;
  /** Makes the location's pairs exactly `personIds`. */
  replacePeopleOfLocation(
    transaction: Transaction,
    input: { readonly locationId: string; readonly personIds: readonly string[] },
  ): void;
}
