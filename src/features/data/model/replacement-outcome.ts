import type { DatabaseReplacementOutcomeDto, PublicError } from '../../../shared/contracts';

/**
 * Два стани, після яких застосунок непрацездатний до перезапуску: базу
 * замінено, або підміна обірвалась із уже закритим зʼєднанням (рішення 85).
 * Решта відмов лишається звичайним `Alert` у своїй секції.
 */
export type ReplacementOutcome =
  | {
      readonly kind: 'REPLACED';
      readonly emergencyCopy: { readonly path: string; readonly structure: 'VERIFIED' | 'CORRUPT' } | null;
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
