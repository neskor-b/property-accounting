import { err, type Result } from '../../../domain/result';
import type {
  BackupReceipt,
  DatabaseSnapshotGateway,
  MaintenanceError,
  StructureCheckDto,
} from '../../ports/database-maintenance';

const SNAPSHOT_CORRUPT_MESSAGE =
  'Копію не створено: перевірка знімка бази виявила пошкодження даних';

function structureProblems(structure: StructureCheckDto): readonly string[] {
  const pages = structure.pages.status === 'CORRUPT' ? structure.pages.problems : [];
  const references =
    structure.references.status === 'VIOLATED'
      ? structure.references.problems.map(
          (problem) => `${problem.table} → ${problem.parentTable}`,
        )
      : [];
  return [...pages, ...references];
}

/**
 * Порядок кроків і є правилом: знімок → перевірка знімка → запечатування,
 * і тимчасовий знімок прибирається в кожній гілці. Завідомо пошкоджена копія
 * гірша за відсутню, бо створює хибну впевненість (§10, рішення 82).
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
