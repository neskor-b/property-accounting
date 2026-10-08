import type { GrammaticalGender } from '../../domain/inflection';
import { normalizeReferenceName } from '../../domain/reference-name';
import { planPersonLocations } from '../../domain/locations/location-assignments';
import { planAttributeValues } from '../../domain/responsible-people/responsible-people';
import { err, ok, type Result } from '../../domain/result';
import type { LocationAssignmentWriter } from '../locations/ports';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { ResponsiblePeopleFailure } from './failures';
import type { ResponsiblePersonWriter } from './ports';

type PersonInput = {
  name: string;
  gender: GrammaticalGender | null;
  attributeValues: readonly { attributeId: string; value: string }[];
  locationIds: readonly string[];
};

/**
 * Creates and saves responsible people. A person, its gender, requisite values and location
 * assignments change together in one transaction.
 */
export class ResponsiblePeopleCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly people: ResponsiblePersonWriter<Transaction>,
    private readonly assignments: LocationAssignmentWriter<Transaction>,
    private readonly createId: () => string,
  ) {}

  public create(input: PersonInput): Promise<Result<{ id: string }, ResponsiblePeopleFailure>> {
    return this.transactions.run<{ id: string }, ResponsiblePeopleFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = normalizeReferenceName(input.name);
        if (!name.ok) return name;
        const plan = planAttributeValues({
          requested: input.attributeValues,
          attributes: this.people.listAttributes(transaction),
        });
        if (!plan.ok) return plan;
        const locations = this.planLocations({
          transaction,
          personId: null,
          requested: input.locationIds,
        });
        if (!locations.ok) return locations;
        const id = this.createId();
        this.people.insertPerson(transaction, { person: { id, name: name.value } });
        this.people.savePersonGender(transaction, { personId: id, gender: input.gender });
        this.people.saveAttributeValues(transaction, { personId: id, ...plan.value });
        this.assignments.replaceLocationsOfPerson(transaction, {
          personId: id,
          locationIds: locations.value,
        });
        return ok({ id });
      },
    });
  }

  /**
   * Every check runs before the first write: a returned failure does not roll
   * back the transaction, so a rejected save must not have written anything.
   */
  public update(
    input: PersonInput & { id: string },
  ): Promise<Result<void, ResponsiblePeopleFailure>> {
    return this.transactions.run<void, ResponsiblePeopleFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = normalizeReferenceName(input.name);
        if (!name.ok) return name;
        const plan = planAttributeValues({
          requested: input.attributeValues,
          attributes: this.people.listAttributes(transaction),
        });
        if (!plan.ok) return plan;
        const locations = this.planLocations({
          transaction,
          personId: input.id,
          requested: input.locationIds,
        });
        if (!locations.ok) return locations;
        if (!this.people.renamePerson(transaction, { id: input.id, name: name.value })) {
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Відповідальну особу не знайдено',
            recordType: 'RESPONSIBLE_PERSON',
            recordId: input.id,
          });
        }
        this.people.savePersonGender(transaction, { personId: input.id, gender: input.gender });
        this.people.saveAttributeValues(transaction, { personId: input.id, ...plan.value });
        this.assignments.replaceLocationsOfPerson(transaction, {
          personId: input.id,
          locationIds: locations.value,
        });
        return ok(undefined);
      },
    });
  }

  private planLocations(input: {
    transaction: Transaction;
    personId: string | null;
    requested: readonly string[];
  }) {
    const { transaction, personId, requested } = input;
    return planPersonLocations({
      requested,
      current:
        personId === null
          ? []
          : this.assignments.listLocationIdsOfPerson(transaction, { personId }),
      locations: this.assignments.listLocationStates(transaction, { ids: requested }),
    });
  }
}
