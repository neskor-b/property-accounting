import { planLocationAssignment, type LocationAssignmentFailure } from '../../../domain/responsible-people';
import { ok, type Result } from '../../../domain/result';
import type { ResponsiblePersonRepository } from '../../ports/responsible-person-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type LocationAssignmentsFailure = LocationAssignmentFailure | { code: 'STORAGE_FAILURE'; message: string };

type Assignment = { locationId: string; personId: string };

const storageFailure: LocationAssignmentsFailure = { code: 'STORAGE_FAILURE', message: 'Не вдалося змінити закріплення особи' };

/** Edits one «місце — особа» pair from the location's side; the person card edits the same pairs (decision 56). */
export class ManageLocationAssignments<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: ResponsiblePersonRepository<Transaction>,
  ) {}

  public assign(input: Assignment): Promise<Result<void, LocationAssignmentsFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const plan = planLocationAssignment({
          location: this.repository.listLocationStates({ transaction, ids: [input.locationId] })[0] ?? null,
          person: this.repository.findPersonState({ transaction, id: input.personId }),
          personId: input.personId,
        });
        if (!plan.ok) return plan;
        this.repository.addLocationAssignment({ transaction, ...input });
        return ok(undefined);
      },
    });
  }

  public unassign(input: Assignment): Promise<Result<void, LocationAssignmentsFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        this.repository.removeLocationAssignment({ transaction, ...input });
        return ok(undefined);
      },
    });
  }
}
