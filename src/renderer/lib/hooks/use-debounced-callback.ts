import { useEffect, useEffectEvent } from 'react';

/**
 * Runs `callback` once `delayMilliseconds` have passed without `delayMilliseconds` or any of
 * `dependencies` changing; each change, and unmount, clears the pending timer. The callback that
 * runs is always the one from the latest render. It also runs once after mount.
 */
export function useDebouncedCallback(
  callback: () => void,
  delayMilliseconds: number,
  dependencies: readonly unknown[],
): void {
  // The timer fires the callback of the latest render without an effect that copies it into a ref
  // after every commit.
  const fire = useEffectEvent(callback);

  useEffect(() => {
    const timer = setTimeout(() => fire(), delayMilliseconds);
    return () => clearTimeout(timer);
    // `dependencies` is a caller-supplied array; this hook's whole purpose is to accept
    // an arbitrary deps list, so ESLint cannot statically verify the spread below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delayMilliseconds, ...dependencies]);
}
