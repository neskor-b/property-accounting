import { replayPostedOperations } from '../../domain/operations/balance-stages';
import { ok, type Result } from '../../domain/result';
import type { BalanceCheckDto } from '../../shared/operations/contract';
import type { OperationFailure } from './failures';
import type { BalanceProjection, OperationJournal } from './ports';

/**
 * Replaces `balances` with a full replay of the posted journal, inside the
 * caller's transaction: the function opens none, so a use case can combine it
 * with its own writes. `wasConsistent` says whether the stored balances
 * already equalled the replay. Fails when the replay goes negative anywhere;
 * the caller's transaction must then be rolled back.
 */
export function rebuildBalancesWithin<Transaction>(input: {
  readonly transaction: Transaction;
  readonly journal: OperationJournal<Transaction>;
  readonly balances: BalanceProjection<Transaction>;
  readonly at: string;
}): Result<BalanceCheckDto, OperationFailure> {
  const operations = input.journal.readPostedChronologically(input.transaction);
  const replayedBalances = replayPostedOperations(operations);
  if (!replayedBalances.ok) {
    return replayedBalances;
  }
  const wasConsistent = input.balances.replaceFromRebuild(input.transaction, {
    balances: replayedBalances.value,
    at: input.at,
  });
  return ok({
    wasConsistent,
    operationCount: operations.length,
    balanceCount: replayedBalances.value.length,
  });
}
