import type { GrammaticalGender } from '../../domain/inflection';

export type StoredPersonAttribute = { id: string; name: string; sortOrder: number; isActive: boolean; showInTable: boolean };

export interface ResponsiblePersonRepository<Transaction> {
  /** In display order. */
  listAttributes(input: { transaction: Transaction }): readonly StoredPersonAttribute[];
  attributeNameTaken(input: { transaction: Transaction; folded: string; exceptId: string | null }): boolean;
  /** The new attribute goes last. */
  insertAttribute(input: { transaction: Transaction; attribute: { id: string; name: string; folded: string } }): StoredPersonAttribute;
  renameAttribute(input: { transaction: Transaction; id: string; name: string; folded: string }): void;
  /** Values stay in the database: deactivation hides an attribute, it does not delete data. */
  deactivateAttribute(input: { transaction: Transaction; id: string }): void;
  attributeUsedByTemplate(input: { transaction: Transaction; id: string }): boolean;
  /** Deletes the definition, all person values and table visibility settings. */
  deleteAttribute(input: { transaction: Transaction; id: string }): void;
  setAttributeShownInTable(input: { transaction: Transaction; id: string; shown: boolean }): void;
  /** Brings a deactivated attribute back; its stored values were never touched. */
  activateAttribute(input: { transaction: Transaction; id: string }): void;
  insertPerson(input: { transaction: Transaction; person: { id: string; name: string } }): void;
  /** `false` when no such person exists. */
  renamePerson(input: { transaction: Transaction; id: string; name: string }): boolean;
  /** `null` is "detect automatically" and removes the stored gender. */
  savePersonGender(input: { transaction: Transaction; personId: string; gender: GrammaticalGender | null }): void;
  listLocationStates(input: { transaction: Transaction; ids: readonly string[] }): readonly { id: string; isActive: boolean }[];
  listLocationAssignments(input: { transaction: Transaction; personId: string }): readonly string[];
  /** Makes the person's assignments exactly `locationIds`. */
  replaceLocationAssignments(input: { transaction: Transaction; personId: string; locationIds: readonly string[] }): void;
  findPersonState(input: { transaction: Transaction; id: string }): { id: string; isActive: boolean } | null;
  /** Idempotent: an existing pair is left as it is. */
  addLocationAssignment(input: { transaction: Transaction; locationId: string; personId: string }): void;
  /** Idempotent: a missing pair is not an error. */
  removeLocationAssignment(input: { transaction: Transaction; locationId: string; personId: string }): void;
  saveAttributeValues(input: {
    transaction: Transaction;
    personId: string;
    upserts: readonly { attributeId: string; value: string }[];
    removals: readonly string[];
  }): void;
}
