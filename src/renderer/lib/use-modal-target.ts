import { useState } from 'react';

/**
 * Which record a modal is open for, plus a counter that grows on every `open`.
 * Give the modal `key={session}` so each opening mounts it empty and nothing typed
 * during an earlier opening leaks into the next. Use `true` as the target for a
 * modal that has no record (creation).
 */
export function useModalTarget<Target>(): {
  readonly target: Target | null;
  readonly session: number;
  open(target: Target): void;
  close(): void;
} {
  const [state, setState] = useState<{ target: Target | null; session: number }>({
    target: null,
    session: 0,
  });

  return {
    target: state.target,
    session: state.session,
    open: (target) => setState((current) => ({ target, session: current.session + 1 })),
    close: () => setState((current) => ({ ...current, target: null })),
  };
}
