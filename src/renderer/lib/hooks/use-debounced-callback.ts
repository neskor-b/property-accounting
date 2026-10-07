import { useEffect, useEffectEvent } from 'react';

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
