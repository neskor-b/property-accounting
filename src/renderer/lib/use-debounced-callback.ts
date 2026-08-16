import { useEffect, useRef } from 'react';

export function useDebouncedCallback(
  callback: () => void,
  delayMilliseconds: number,
  dependencies: readonly unknown[],
): void {
  const latestCallback = useRef(callback);
  latestCallback.current = callback;

  useEffect(() => {
    const timer = setTimeout(() => latestCallback.current(), delayMilliseconds);
    return () => clearTimeout(timer);
  }, [delayMilliseconds, ...dependencies]);
}
