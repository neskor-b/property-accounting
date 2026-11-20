import { planMerge } from '../../domain/data-merge/plan-merge';
import { resolveMerge, type MergeDecisionFailure } from '../../domain/data-merge/resolve-merge';
import { err, ok, type Result } from '../../domain/result';
import type { MergeDecisionDto, MergeReceiptDto } from '../../shared/data-merge/contract';
import { rebuildBalancesWithin } from '../operations/rebuild-balances';
import type { BalanceProjection, OperationJournal } from '../operations/ports';
import { storageFailure } from '../storage-failure';
import type { TransactionRunner } from '../transaction-runner';
import type { MergeFailure } from './failures';
import { toMergeWarningDto } from './merge-analysis-dto';
import type { LoadedMergeSource, MergeSourceReader, MergeStore } from './ports';
import { readMergeSources } from './read-merge-sources';

/**
 * Merges the chosen backup copies into the working database with the user's
 * decisions, in one transaction. The copies are read again and must still
 * match the checksums the user analysed; the plan is recomputed inside the
 * transaction, so a decision that no longer fits is refused. After the rows are
 * applied `balances` is rebuilt from the journal and every reference is checked;
 * any failure there is `MERGE_RESULT_INVALID` and the transaction rolls back,
 * leaving the database as it was. A merge with nothing to apply writes nothing, not even
 * the balances rebuild, and reports `balances: null`.
 */
export class MergeBackups<Transaction> {
  private readonly transactions: TransactionRunner<Transaction>;
  private readonly reader: MergeSourceReader;
  private readonly store: MergeStore<Transaction>;
  private readonly journal: OperationJournal<Transaction>;
  private readonly balances: BalanceProjection<Transaction>;
  private readonly system: { readonly now: () => string };

  public constructor(dependencies: {
    readonly transactions: TransactionRunner<Transaction>;
    readonly reader: MergeSourceReader;
    readonly store: MergeStore<Transaction>;
    readonly journal: OperationJournal<Transaction>;
    readonly balances: BalanceProjection<Transaction>;
    readonly system: { readonly now: () => string };
  }) {
    this.transactions = dependencies.transactions;
    this.reader = dependencies.reader;
    this.store = dependencies.store;
    this.journal = dependencies.journal;
    this.balances = dependencies.balances;
    this.system = dependencies.system;
  }

  public async execute(input: {
    readonly sources: readonly { readonly path: string; readonly checksum: string }[];
    readonly decisions: readonly MergeDecisionDto[];
  }): Promise<Result<MergeReceiptDto, MergeFailure>> {
    const copies = await readMergeSources(
      this.reader,
      input.sources.map((source) => source.path),
    );
    if (!copies.ok) {
      return copies;
    }
    const analysed = new Map(input.sources.map((source) => [source.path, source.checksum]));
    const changed = copies.value.find((copy) => analysed.get(copy.source.id) !== copy.checksum);
    if (changed !== undefined) {
      return err({
        code: 'MERGE_SOURCE_CHANGED',
        message: 'Файл копії змінився після аналізу. Оберіть копії та проаналізуйте їх знову',
        path: changed.source.id,
      });
    }

    return this.transactions.run<MergeReceiptDto, MergeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => this.mergeWithin(transaction, copies.value, input.decisions),
    });
  }

  private mergeWithin(
    transaction: Transaction,
    copies: readonly LoadedMergeSource[],
    decisions: readonly MergeDecisionDto[],
  ): Result<MergeReceiptDto, MergeFailure> {
    const descriptors = this.store.descriptors();
    const sources = [this.store.readWorking(), ...copies.map((copy) => copy.source)];
    const plan = planMerge({ descriptors, sources });
    const resolved = resolveMerge({ descriptors, sources, plan, decisions });
    if (!resolved.ok) {
      return err(decisionFailure(resolved.error));
    }

    const { writes, deletes, aliases } = resolved.value;
    if (writes.length === 0 && deletes.length === 0 && aliases.length === 0) {
      return ok({
        ...resolved.value.summary,
        warnings: resolved.value.warnings.map(toMergeWarningDto),
        balances: null,
      });
    }

    try {
      this.store.apply(transaction, resolved.value);
    } catch {
      // The database refused the merged rows (a unique value taken, a CHECK failed): the chosen
      // decisions lead to a state it cannot hold. The detail is an infrastructure matter; the
      // transaction rolls back because this returns a failure.
      return err(
        resultInvalid('Базі не вдалося прийняти обʼєднані дані. Змініть рішення та повторіть', []),
      );
    }

    const rebuilt = rebuildBalancesWithin({
      transaction,
      journal: this.journal,
      balances: this.balances,
      at: this.system.now(),
    });
    if (!rebuilt.ok) {
      return err(
        resultInvalid('Підсумковий журнал операцій недійсний, залишки не збігаються', [
          rebuilt.error.message,
        ]),
      );
    }

    const problems = this.store.checkReferences(transaction);
    if (problems.length > 0) {
      return err(resultInvalid('У результаті лишилися недійсні посилання між записами', problems));
    }

    return ok({
      ...resolved.value.summary,
      warnings: resolved.value.warnings.map(toMergeWarningDto),
      balances: rebuilt.value,
    });
  }
}

function resultInvalid(reason: string, problems: readonly string[]): MergeFailure {
  return {
    code: 'MERGE_RESULT_INVALID',
    message: `Обʼєднання відхилено, базу не змінено. ${reason}`,
    problems,
  };
}

function decisionFailure(failure: MergeDecisionFailure): MergeFailure {
  return failure.code === 'MERGE_DECISIONS_INCOMPLETE'
    ? {
        code: 'MERGE_DECISIONS_INCOMPLETE',
        message: `Не всі розбіжності вирішено: ${failure.conflictIds.length}`,
        conflictIds: failure.conflictIds,
      }
    : {
        code: 'MERGE_DECISIONS_INVALID',
        message: 'Рішення не відповідають поточному стану копій і бази. Проаналізуйте копії знову',
        conflictIds: failure.conflictIds,
      };
}
