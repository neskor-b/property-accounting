import { useEffect, useRef } from 'react';

export function useDebouncedCallback(
  callback: () => void,
  delayMilliseconds: number,
  dependencies: readonly unknown[],
): void {
  const latestCallback = useRef(callback);

  // Refs are not written during render; keep the ref current by writing it in an
  // effect that runs after every commit, before the debounce timer below can fire.
  useEffect(() => {
    latestCallback.current = callback;
  });

  useEffect(() => {
    const timer = setTimeout(() => latestCallback.current(), delayMilliseconds);
    return () => clearTimeout(timer);
    // `dependencies` is a caller-supplied array; this hook's whole purpose is to accept
    // an arbitrary deps list, so ESLint cannot statically verify the spread below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delayMilliseconds, ...dependencies]);
}
