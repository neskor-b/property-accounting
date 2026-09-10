import { useCallback, useSyncExternalStore } from 'react';
import { useRouter } from '@tanstack/react-router';

export type HistoryPosition = {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
};

/**
 * Стек історії живе поза React і змінюється без його відома, тому читати його
 * під час рендеру означало б нечистий рендер (§7). `useSyncExternalStore` —
 * саме той інструмент, а не ефект: підписка вже є в роутера. Знімок — рядок,
 * бо знімок мусить бути стабільним значенням: новий об'єкт щоразу дав би
 * нескінченний цикл ререндерів.
 */
export function useHistoryPosition(): HistoryPosition {
  const router = useRouter();
  // Стабільна `subscribe` — той випадок, для якого §7 дозволяє `useCallback`:
  // від її ідентичності залежить, чи не перепідпишеться сховище щорендеру.
  const subscribe = useCallback(
    (onStoreChange: () => void) => router.history.subscribe(onStoreChange),
    [router],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${router.history.location.state.__TSR_index}:${router.history.length}`,
  );

  const [index, length] = snapshot.split(':').map(Number);
  return { canGoBack: index > 0, canGoForward: index < length - 1 };
}
