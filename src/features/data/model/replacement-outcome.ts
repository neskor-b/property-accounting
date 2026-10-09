import type { DatabaseReplacementOutcomeDto } from '../../../shared/data/contract';
import type { PublicError } from '../../../shared/ipc/result';

/**
 * The two states after which the application is unusable until relaunch: the database was
 * replaced, or the swap failed after the connection was already closed (see architecture.md,
 * "Невдала підміна відкочується, зʼєднання не відкривається знову"). Every other refusal stays
 * an ordinary `Alert` in its own section.
 */
export type ReplacementOutcome =
  | {
      readonly kind: 'REPLACED';
      readonly emergencyCopy: {
        readonly path: string;
        readonly structure: 'VERIFIED' | 'CORRUPT';
      } | null;
    }
  | { readonly kind: 'INTERRUPTED'; readonly message: string };

export function replacementOutcomeOf(input: {
  readonly value: DatabaseReplacementOutcomeDto | undefined;
  readonly error: PublicError | null;
}): ReplacementOutcome | null {
  if (input.error?.code === 'REPLACEMENT_INTERRUPTED') {
    return { kind: 'INTERRUPTED', message: input.error.message };
  }
  if (input.value?.status === 'REPLACED') {
    return { kind: 'REPLACED', emergencyCopy: input.value.emergencyCopy };
  }
  return null;
}
