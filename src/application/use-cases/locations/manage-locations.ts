import {
  planLocationPeople,
  type LocationPeopleFailure,
  type PersonLocationFailure,
} from '../../../domain/location-assignments';
import { normalizeReferenceName, type ReferenceNameFailure } from '../../../domain/reference-name';
import { ok, type Result } from '../../../domain/result';
import type { LocationAssignmentRepository } from '../../ports/location-assignment-repository';
import type { LocationRepository } from '../../ports/location-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type LocationsFailure =
  | ReferenceNameFailure
  | PersonLocationFailure
  | LocationPeopleFailure
  | { code: 'STORAGE_FAILURE'; message: string };

const storageFailure: LocationsFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти місце зберігання',
};

/** The location card's save: its name and the people assigned to it change together or not at all. */
export class ManageLocations<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly locations: LocationRepository<Transaction>,
    private readonly assignments: LocationAssignmentRepository<Transaction>,
  ) {}

  /**
   * `personIds` is the desired set of people. Every check runs before the first write: a returned
   * failure does not roll the transaction back, so a rejected save must not have written anything.
   */
  public update(input: {
    id: string;
    name: string;
    personIds: readonly string[];
  }): Promise<Result<void, LocationsFailure>> {
    const name = normalizeReferenceName(input.name);
    if (!name.ok) return Promise.resolve(name);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const plan = planLocationPeople({
          location:
            this.assignments.listLocationStates({ transaction, ids: [input.id] })[0] ?? null,
          requested: input.personIds,
          current: this.assignments.listPersonIdsOfLocation({ transaction, locationId: input.id }),
          people: this.assignments.listPersonStates({ transaction, ids: input.personIds }),
        });
        if (!plan.ok) return plan;
        this.locations.rename({ transaction, id: input.id, name: name.value });
        this.assignments.replacePeopleOfLocation({
          transaction,
          locationId: input.id,
          personIds: plan.value,
        });
        return ok(undefined);
      },
    });
  }
}
