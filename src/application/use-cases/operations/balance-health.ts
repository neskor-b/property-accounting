import { err, ok, type Result } from '../../../domain/result';
import type { AppError, BalanceCheckDto } from '../../ports/operation-repository';

/**
 * The state of the `balances` projection relative to the journal. Lives next to operations, because it
 * derives from the `BalanceCheckDto` of their port, and is needed by two read
 * scenarios: home (§8.1) and the integrity report (§8.6).
 */
export type BalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

/**
 * An unreproducible journal is a state the screen shows, not a read failure:
 * the rest of the report stays useful. Any other failure passes through.
 */
export function resolveBalanceHealth(
  consistency: Result<BalanceCheckDto, AppError>,
): Result<BalanceHealthDto, AppError> {
  if (consistency.ok) {
    return ok(
      consistency.value.wasConsistent
        ? { status: 'CONSISTENT' }
        : { status: 'MISMATCH' },
    );
  }
  if (consistency.error.code === 'INCONSISTENT_JOURNAL') {
    return ok({ status: 'UNREPLAYABLE', message: consistency.error.message });
  }
  return err(consistency.error);
}
