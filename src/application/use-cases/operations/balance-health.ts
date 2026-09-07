import { err, ok, type Result } from '../../../domain/result';
import type { AppError, BalanceCheckDto } from '../../ports/operation-repository';

/**
 * Стан проєкції `balances` відносно журналу. Живе поряд з операціями, бо
 * походить від `BalanceCheckDto` їхнього порту, і потрібен двом читальним
 * сценаріям: головній (§8.1) і звіту цілісності (§8.6).
 */
export type BalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

/**
 * Невідтворний журнал — це стан, який екран показує, а не відмова читання:
 * решта звіту лишається корисною. Будь-яка інша відмова проходить далі.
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
