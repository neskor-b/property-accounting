import { err, type Result } from '../../../domain/result';
import type {
  BackupReceipt,
  DatabaseSnapshotGateway,
  MaintenanceError,
} from '../../ports/database-maintenance';
import { structureProblems } from './structure-problems';

const SNAPSHOT_CORRUPT_MESSAGE =
  'Копію не створено: перевірка знімка бази виявила пошкодження даних';

/**
 * The order of the steps is the rule: snapshot → check the snapshot → seal,
 * and the temporary snapshot is removed in every branch. A known-corrupt copy is
 * worse than none, because it creates false confidence (§10, decision 82).
 */
export class CreateBackup {
  public constructor(private readonly gateway: DatabaseSnapshotGateway) {}

  public async execute(input: {
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>> {
    const snapshot = await this.gateway.createSnapshot();
    if (!snapshot.ok) {
      return snapshot;
    }

    try {
      const verified = await this.gateway.verifySnapshot(snapshot.value);
      if (!verified.ok) {
        return verified;
      }

      const problems = structureProblems(verified.value);
      if (problems.length > 0) {
        return err({
          code: 'BACKUP_SNAPSHOT_CORRUPT',
          message: SNAPSHOT_CORRUPT_MESSAGE,
          problems,
        });
      }

      return await this.gateway.sealSnapshot({
        snapshot: snapshot.value,
        destinationPath: input.destinationPath,
      });
    } finally {
      await this.gateway.discardSnapshot(snapshot.value);
    }
  }
}
