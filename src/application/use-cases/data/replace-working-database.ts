import { err, ok, type Result } from '../../../domain/result';
import type {
  DatabaseSnapshotGateway,
  EmergencyCopyDto,
  MaintenanceError,
  ReplacementReceipt,
  ReplacementSource,
  WorkingDatabaseReplacement,
} from '../../ports/database-maintenance';
import { structureProblems } from './structure-problems';

const CANDIDATE_CORRUPT_MESSAGE =
  'Заміну скасовано: файл, яким мали замінити базу, містить пошкодження. Робоча база лишилась без змін';
const EMERGENCY_COPY_FAILED_MESSAGE =
  'Заміну скасовано: не вдалося створити аварійну копію поточної бази. Робоча база лишилась без змін';

/**
 * Порядок кроків і є правилом §10: кандидат → перевірка кандидата → аварійна
 * копія → підміна. Робоча база не змінюється, доки перші три кроки не пройшли,
 * а кандидат прибирається в кожній гілці.
 */
export class ReplaceWorkingDatabase {
  public constructor(
    private readonly replacement: WorkingDatabaseReplacement,
    private readonly snapshots: DatabaseSnapshotGateway,
  ) {}

  public async execute(input: {
    readonly source: ReplacementSource;
  }): Promise<Result<ReplacementReceipt, MaintenanceError>> {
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

      const emergencyCopy = await this.captureEmergencyCopy();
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

  /**
   * Аварійна копія запечатується навіть із пошкодженого знімка (рішення 83):
   * вона фіксує стан «до дії», а не претендує на здорову базу. Інакше саме той
   * випадок, заради якого існує відновлення, лишився б без відновлення.
   */
  private async captureEmergencyCopy(): Promise<Result<EmergencyCopyDto, MaintenanceError>> {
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
        destinationPath: this.replacement.emergencyCopyPath(),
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
