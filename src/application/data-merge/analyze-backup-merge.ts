import { planMerge } from '../../domain/data-merge/plan-merge';
import { ok, type Result } from '../../domain/result';
import type { MergeAnalysisDto } from '../../shared/data-merge/contract';
import type { MergeFailure } from './failures';
import { toMergeAnalysisDto } from './merge-analysis-dto';
import type { MergeSourceReader, MergeStore } from './ports';
import { readMergeSources } from './read-merge-sources';

/** The read half of the merge store: all the analysis needs. */
type WorkingDatabaseReader = Pick<MergeStore<never>, 'descriptors' | 'readWorking'>;

/**
 * Compares the chosen backup copies with the working database and reports what
 * is new, identical and in conflict. Read-only: it opens no transaction and
 * writes nothing. A repeated path counts once; the first unreadable copy fails
 * the analysis with its own failure.
 */
export class AnalyzeBackupMerge {
  private readonly reader: MergeSourceReader;
  private readonly store: WorkingDatabaseReader;

  public constructor(dependencies: {
    readonly reader: MergeSourceReader;
    readonly store: WorkingDatabaseReader;
  }) {
    this.reader = dependencies.reader;
    this.store = dependencies.store;
  }

  public async execute(input: {
    readonly paths: readonly string[];
  }): Promise<Result<MergeAnalysisDto, MergeFailure>> {
    const copies = await readMergeSources(this.reader, input.paths);
    if (!copies.ok) {
      return copies;
    }
    const descriptors = this.store.descriptors();
    const plan = planMerge({
      descriptors,
      sources: [this.store.readWorking(), ...copies.value.map((copy) => copy.source)],
    });
    return ok(toMergeAnalysisDto({ plan, copies: copies.value, descriptors }));
  }
}
