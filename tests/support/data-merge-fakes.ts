import type {
  AggregateDescriptor,
  MergeRow,
  MergeSource,
} from '../../src/domain/data-merge/merge-model';
import { WORKING_SOURCE } from '../../src/domain/data-merge/merge-model';
import type { ResolvedMerge } from '../../src/domain/data-merge/resolve-merge';
import { err, ok, type Result } from '../../src/domain/result';
import type {
  BalanceProjection,
  OperationJournal,
  OperationRecord,
} from '../../src/application/operations/ports';
import type { MergeFailure } from '../../src/application/data-merge/failures';
import type {
  LoadedMergeSource,
  MergeSourceReader,
  MergeStore,
} from '../../src/application/data-merge/ports';

/** Test doubles for the backup merge use cases. */

export const locationsDescriptor: AggregateDescriptor = {
  root: 'locations',
  children: [],
  uniqueKeys: [],
  references: [],
};

export const templatesDescriptor: AggregateDescriptor = {
  root: 'document_templates',
  children: [],
  uniqueKeys: [],
  references: [],
};

export function location(id: string, name = id): MergeRow {
  return { id, name, updated_at: '2026-01-01' };
}

export function workingSource(tables: MergeSource['tables']): MergeSource {
  return { id: WORKING_SOURCE, tables };
}

export function loadedCopy(
  path: string,
  tables: MergeSource['tables'],
  checksum = 'a'.repeat(64),
): LoadedMergeSource {
  return {
    source: { id: path, tables },
    checksum,
    byteLength: 100,
    createdAt: '2026-11-01T10:00:00.000Z',
  };
}

export class FakeReader implements MergeSourceReader {
  public readonly reads: string[] = [];

  public constructor(
    private readonly copies: Readonly<Record<string, Result<LoadedMergeSource, MergeFailure>>>,
  ) {}

  public read(path: string): Promise<Result<LoadedMergeSource, MergeFailure>> {
    this.reads.push(path);
    return Promise.resolve(
      this.copies[path] ?? err({ code: 'MERGE_SOURCE_INVALID', message: 'Немає файлу', path }),
    );
  }
}

export class FakeStore implements MergeStore<string> {
  public readonly applied: ResolvedMerge[] = [];
  public referenceProblems: readonly string[] = [];
  public applyError: Error | null = null;

  public constructor(
    private readonly working: MergeSource,
    private readonly aggregates: readonly AggregateDescriptor[] = [locationsDescriptor],
  ) {}

  public descriptors(): readonly AggregateDescriptor[] {
    return this.aggregates;
  }

  public readWorking(): MergeSource {
    return this.working;
  }

  public apply(_transaction: string, resolved: ResolvedMerge): void {
    if (this.applyError !== null) {
      throw this.applyError;
    }
    this.applied.push(resolved);
  }

  public checkReferences(): readonly string[] {
    return this.referenceProblems;
  }
}

export function operationJournal(
  posted: readonly OperationRecord[] = [],
): OperationJournal<string> {
  return { readPostedChronologically: () => [...posted] } as unknown as OperationJournal<string>;
}

/** A posted write-off from an empty holder: replaying it fails with an inconsistent journal. */
export const impossibleWriteOff = {
  id: 'O-bad',
  primitive: 'OUTGOING',
  operationDate: '2026-01-01',
  source: { locationId: 'L1', personId: null },
  destination: null,
  lines: [{ inventoryItemId: 'I1', quantityMilli: 1000, servedSince: null }],
} as unknown as OperationRecord;

export class FakeBalances {
  public rebuilds = 0;

  public replaceFromRebuild(): boolean {
    this.rebuilds += 1;
    return true;
  }
}

export function asBalances(fake: FakeBalances): BalanceProjection<string> {
  return fake as unknown as BalanceProjection<string>;
}

export function fakeTransactions() {
  const calls = { runs: 0 };
  return {
    calls,
    runner: {
      run: <Value, Failure>(input: {
        work: (transaction: string) => Result<Value, Failure>;
        persistenceFailure: Failure;
      }) => {
        calls.runs += 1;
        return Promise.resolve(input.work('tx'));
      },
    },
  };
}

export { ok };
