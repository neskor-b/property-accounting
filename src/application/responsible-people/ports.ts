import type { GrammaticalGender } from '../../domain/inflection';
import type { Result } from '../../domain/result';
import type {
  PersonAttributeDto,
  ResponsiblePersonDto,
} from '../../shared/responsible-people/contract';
import type { StorageFailure } from '../storage-failure';

/**
 * Writes responsible people and their requisites (attributes, genders, values). Holds no rules and
 * never opens a transaction; its reads serve the checks inside a command's transaction. Location
 * assignments belong to `LocationAssignmentWriter` in `application/locations/ports`.
 */
export interface ResponsiblePersonWriter<Transaction> {
  /** In display order. */
  listAttributes(transaction: Transaction): readonly PersonAttributeDto[];
  attributeNameTaken(
    transaction: Transaction,
    input: { readonly folded: string; readonly exceptId: string | null },
  ): boolean;
  /** The new attribute goes last. */
  insertAttribute(
    transaction: Transaction,
    input: { readonly attribute: { id: string; name: string; folded: string } },
  ): PersonAttributeDto;
  renameAttribute(
    transaction: Transaction,
    input: { readonly id: string; readonly name: string; readonly folded: string },
  ): void;
  /** Values stay in the database: deactivation hides an attribute, it does not delete data. */
  deactivateAttribute(transaction: Transaction, input: { readonly id: string }): void;
  attributeUsedByTemplate(transaction: Transaction, input: { readonly id: string }): boolean;
  /** Deletes the definition, all person values and table visibility settings. */
  deleteAttribute(transaction: Transaction, input: { readonly id: string }): void;
  setAttributeShownInTable(
    transaction: Transaction,
    input: { readonly id: string; readonly shown: boolean },
  ): void;
  /** Brings a deactivated attribute back; its stored values were never touched. */
  activateAttribute(transaction: Transaction, input: { readonly id: string }): void;
  insertPerson(
    transaction: Transaction,
    input: { readonly person: { id: string; name: string } },
  ): void;
  /** `false` when no such person exists. */
  renamePerson(
    transaction: Transaction,
    input: { readonly id: string; readonly name: string },
  ): boolean;
  /** `null` is "detect automatically" and removes the stored gender. */
  savePersonGender(
    transaction: Transaction,
    input: { readonly personId: string; readonly gender: GrammaticalGender | null },
  ): void;
  saveAttributeValues(
    transaction: Transaction,
    input: {
      readonly personId: string;
      readonly upserts: readonly { attributeId: string; value: string }[];
      readonly removals: readonly string[];
    },
  ): void;
}

/** Screen reads of responsible people and their requisites, as DTOs. */
export interface ResponsiblePeopleReader {
  /** A person with gender, requisite values and locations in one query. */
  listPeople(input: {
    readonly includeInactive: boolean;
  }): Result<readonly ResponsiblePersonDto[], StorageFailure>;
  /** In display order. */
  listAttributes(): Result<readonly PersonAttributeDto[], StorageFailure>;
}
