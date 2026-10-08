export type AssignableState = { id: string; isActive: boolean };

/**
 * Sole owner of the `location_person_assignments` pairs: the person card and the location card both edit
 * them, and neither may write the table through another port. Configuration, not accounting — it never
 * touches balances (decision 56).
 */
export interface LocationAssignmentRepository<Transaction> {
  /** Unknown ids are absent from the result. */
  listLocationStates(input: {
    transaction: Transaction;
    ids: readonly string[];
  }): readonly AssignableState[];
  /** Unknown ids are absent from the result. */
  listPersonStates(input: {
    transaction: Transaction;
    ids: readonly string[];
  }): readonly AssignableState[];
  listLocationIdsOfPerson(input: { transaction: Transaction; personId: string }): readonly string[];
  listPersonIdsOfLocation(input: {
    transaction: Transaction;
    locationId: string;
  }): readonly string[];
  /** Makes the person's pairs exactly `locationIds`. */
  replaceLocationsOfPerson(input: {
    transaction: Transaction;
    personId: string;
    locationIds: readonly string[];
  }): void;
  /** Makes the location's pairs exactly `personIds`. */
  replacePeopleOfLocation(input: {
    transaction: Transaction;
    locationId: string;
    personIds: readonly string[];
  }): void;
}
