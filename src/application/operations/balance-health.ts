import type { BalanceCheckDto, BalanceHealthDto } from '../../shared/operations/contract';
import { err, ok, type Result } from '../../domain/result';
import type { AppError } from '../ports/operation-repository';

/**
 * An unreproducible journal is a state the screen shows, not a read failure:
 * the rest of the report stays useful. Any other failure passes through.
 */
export function resolveBalanceHealth(
  consistency: Result<BalanceCheckDto, AppError>,
): Result<BalanceHealthDto, AppError> {
  if (consistency.ok) {
    return ok(consistency.value.wasConsistent ? { status: 'CONSISTENT' } : { status: 'MISMATCH' });
  }
  if (consistency.error.code === 'INCONSISTENT_JOURNAL') {
    return ok({ status: 'UNREPLAYABLE', message: consistency.error.message });
  }
  return err(consistency.error);
}
