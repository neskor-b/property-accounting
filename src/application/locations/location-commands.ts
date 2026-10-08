import { planLocationPeople } from '../../domain/locations/location-assignments';
import { normalizeReferenceName } from '../../domain/reference-name';
import { ok, type Result } from '../../domain/result';
import type { LocationUpdateRequest } from '../../shared/locations/contract';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { LocationsFailure } from './failures';
import type { LocationAssignmentWriter, LocationWriter } from './ports';

/** The location card's save: its name and the people assigned to it change together or not at all. */
export class LocationCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly locations: LocationWriter<Transaction>,
    private readonly assignments: LocationAssignmentWriter<Transaction>,
  ) {}

  /**
   * `personIds` is the desired set of people. Every check runs before the first write: a returned
   * failure does not roll the transaction back, so a rejected save must not have written anything.
   */
  public update(request: LocationUpdateRequest): Promise<Result<void, LocationsFailure>> {
    return this.transactions.run<void, LocationsFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = normalizeReferenceName(request.name);
        if (!name.ok) return name;
        const plan = planLocationPeople({
          location:
            this.assignments.listLocationStates(transaction, { ids: [request.id] })[0] ?? null,
          requested: request.personIds,
          current: this.assignments.listPersonIdsOfLocation(transaction, {
            locationId: request.id,
          }),
          people: this.assignments.listPersonStates(transaction, { ids: request.personIds }),
        });
        if (!plan.ok) return plan;
        this.locations.rename(transaction, { id: request.id, name: name.value });
        this.assignments.replacePeopleOfLocation(transaction, {
          locationId: request.id,
          personIds: plan.value,
        });
        return ok(undefined);
      },
    });
  }
}
