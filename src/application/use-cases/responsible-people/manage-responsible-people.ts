import type { GrammaticalGender } from '../../../domain/inflection';
import { normalizeReferenceName, type ReferenceNameFailure } from '../../../domain/reference-name';
import {
  planPersonLocations,
  type PersonLocationFailure,
} from '../../../domain/location-assignments';
import {
  planAttributeValues,
  type PersonAttributeFailure,
} from '../../../domain/responsible-people';
import { err, ok, type Result } from '../../../domain/result';
import type { LocationAssignmentRepository } from '../../ports/location-assignment-repository';
import type {
  ResponsiblePeopleQueries,
  ResponsiblePersonDto,
} from '../../ports/responsible-people-queries';
import type { ResponsiblePersonRepository } from '../../ports/responsible-person-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type ResponsiblePeopleFailure =
  | PersonAttributeFailure
  | PersonLocationFailure
  | ReferenceNameFailure
  | { code: 'STORAGE_FAILURE'; message: string }
  | {
      code: 'CATALOG_RECORD_NOT_FOUND';
      message: string;
      recordType: 'RESPONSIBLE_PERSON';
      recordId: string;
    };

type PersonInput = {
  name: string;
  gender: GrammaticalGender | null;
  attributeValues: readonly { attributeId: string; value: string }[];
  locationIds: readonly string[];
};

const storageFailure: ResponsiblePeopleFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти відповідальну особу',
};

export class ManageResponsiblePeople<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: ResponsiblePersonRepository<Transaction>,
    private readonly assignments: LocationAssignmentRepository<Transaction>,
    private readonly queries: ResponsiblePeopleQueries,
    private readonly createId: () => string,
  ) {}

  public list(input: {
    includeInactive: boolean;
  }): Promise<Result<readonly ResponsiblePersonDto[], ResponsiblePeopleFailure>> {
    try {
      return Promise.resolve(ok(this.queries.list(input)));
    } catch {
      return Promise.resolve(err(storageFailure));
    }
  }

  public create(input: PersonInput): Promise<Result<{ id: string }, ResponsiblePeopleFailure>> {
    const name = normalizeReferenceName(input.name);
    if (!name.ok) return Promise.resolve(name);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const plan = planAttributeValues({
          requested: input.attributeValues,
          attributes: this.repository.listAttributes({ transaction }),
        });
        if (!plan.ok) return plan;
        const locations = this.planLocations({
          transaction,
          personId: null,
          requested: input.locationIds,
        });
        if (!locations.ok) return locations;
        const id = this.createId();
        this.repository.insertPerson({ transaction, person: { id, name: name.value } });
        this.repository.savePersonGender({ transaction, personId: id, gender: input.gender });
        this.repository.saveAttributeValues({ transaction, personId: id, ...plan.value });
        this.assignments.replaceLocationsOfPerson({
          transaction,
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
    const name = normalizeReferenceName(input.name);
    if (!name.ok) return Promise.resolve(name);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const plan = planAttributeValues({
          requested: input.attributeValues,
          attributes: this.repository.listAttributes({ transaction }),
        });
        if (!plan.ok) return plan;
        const locations = this.planLocations({
          transaction,
          personId: input.id,
          requested: input.locationIds,
        });
        if (!locations.ok) return locations;
        if (!this.repository.renamePerson({ transaction, id: input.id, name: name.value })) {
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Відповідальну особу не знайдено',
            recordType: 'RESPONSIBLE_PERSON',
            recordId: input.id,
          });
        }
        this.repository.savePersonGender({ transaction, personId: input.id, gender: input.gender });
        this.repository.saveAttributeValues({ transaction, personId: input.id, ...plan.value });
        this.assignments.replaceLocationsOfPerson({
          transaction,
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
          : this.assignments.listLocationIdsOfPerson({ transaction, personId }),
      locations: this.assignments.listLocationStates({ transaction, ids: requested }),
    });
  }
}
