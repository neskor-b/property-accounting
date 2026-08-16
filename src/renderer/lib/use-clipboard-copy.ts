import { useCallback } from 'react';

export function useClipboardCopy(): (text: string) => void {
  return useCallback((text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }, []);
}
