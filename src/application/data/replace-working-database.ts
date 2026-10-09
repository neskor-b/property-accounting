import { err, ok, type Result } from '../../domain/result';
import type {
  DatabaseSnapshotGateway,
  ReplacementReceipt,
  ReplacementSource,
  WorkingDatabaseReplacement,
} from './ports';
import type { DataFailure } from './failures';
import type { EmergencyCopyDto } from '../../shared/data/contract';
import { structureProblems } from './structure-problems';

const CANDIDATE_CORRUPT_MESSAGE =
  'Заміну скасовано: файл, яким мали замінити базу, містить пошкодження. Робоча база лишилась без змін';
const EMERGENCY_COPY_FAILED_MESSAGE =
  'Заміну скасовано: не вдалося створити аварійну копію поточної бази. Робоча база лишилась без змін';

/**
 * The order of the steps is the §10 rule: candidate → check the candidate → emergency
 * copy → swap. The working database does not change until the first three steps have passed,
 * and the candidate is removed in every branch. The emergency copy of a restore is always
 * mandatory — a safeguard against a foreign file; a copy before a new empty database
 * is made only if the user chose a place for it themselves (§10, decision 92).
 */
export class ReplaceWorkingDatabase {
  public constructor(
    private readonly replacement: WorkingDatabaseReplacement,
    private readonly snapshots: DatabaseSnapshotGateway,
  ) {}

  public async execute(input: {
    readonly source: ReplacementSource;
  }): Promise<Result<ReplacementReceipt, DataFailure>> {
    const candidate = await this.replacement.prepareCandidate(input.source);
    if (!candidate.ok) {
      return candidate;
    }

    try {
      const verified = await this.replacement.verifyCandidate(candidate.value);
      if (!verified.ok) {
        return verified;
      }

      const problems = structureProblems(verified.value);
      if (problems.length > 0) {
        return err({
          code: 'REPLACEMENT_CANDIDATE_CORRUPT',
          message: CANDIDATE_CORRUPT_MESSAGE,
          problems,
        });
      }

      const destinationPath = this.emergencyCopyDestination(input.source);
      const emergencyCopy =
        destinationPath === null ? ok(null) : await this.captureEmergencyCopy(destinationPath);
      if (!emergencyCopy.ok) {
        return emergencyCopy;
      }

      const swapped = await this.replacement.swapWorkingDatabase(candidate.value);
      if (!swapped.ok) {
        return swapped;
      }

      return ok({ emergencyCopy: emergencyCopy.value });
    } finally {
      await this.replacement.discardCandidate(candidate.value);
    }
  }

  private emergencyCopyDestination(source: ReplacementSource): string | null {
    return source.kind === 'BACKUP_CONTAINER'
      ? this.replacement.emergencyCopyPath()
      : source.emergencyCopyDestinationPath;
  }

  /**
   * The emergency copy is sealed even from a corrupt snapshot (decision 83):
   * it records the state "before the action" and does not claim to be a healthy database. Otherwise the very
   * case for which restoring exists would be left without restoring.
   */
  private async captureEmergencyCopy(
    destinationPath: string,
  ): Promise<Result<EmergencyCopyDto, DataFailure>> {
    const snapshot = await this.snapshots.createSnapshot();
    if (!snapshot.ok) {
      return err({ code: 'EMERGENCY_COPY_FAILED', message: EMERGENCY_COPY_FAILED_MESSAGE });
    }

    try {
      const verified = await this.snapshots.verifySnapshot(snapshot.value);
      const structure =
        verified.ok && structureProblems(verified.value).length === 0 ? 'VERIFIED' : 'CORRUPT';
      const sealed = await this.snapshots.sealSnapshot({
        snapshot: snapshot.value,
        destinationPath,
      });
      if (!sealed.ok) {
        return err({ code: 'EMERGENCY_COPY_FAILED', message: EMERGENCY_COPY_FAILED_MESSAGE });
      }
      return ok({ path: sealed.value.path, structure });
    } finally {
      await this.snapshots.discardSnapshot(snapshot.value);
    }
  }
}
