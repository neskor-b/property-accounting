import { useState, useSyncExternalStore } from 'react';
import { useRouter, type RouterHistory } from '@tanstack/react-router';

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
function createHistoryPositionStore(history: RouterHistory) {
  let branchEndIndex = Math.max(history.location.state.__TSR_index, history.length - 1);

  return {
    subscribe(onStoreChange: () => void) {
      return history.subscribe(({ location, action }) => {
        const index = location.state.__TSR_index;
        // Browser history truncates a forward branch only in TanStack History's queued
        // microtask. The PUSH notification arrives first, so `history.length` is stale
        // here; the new entry is nevertheless the synchronous end of the active branch.
        branchEndIndex = action.type === 'PUSH' ? index : Math.max(branchEndIndex, index);
        onStoreChange();
      });
    },
    getSnapshot() {
      return `${history.location.state.__TSR_index}:${branchEndIndex}`;
    },
  };
}

export function useHistoryPosition(): HistoryPosition {
  const router = useRouter();
  // The store owns mutable external-subscription state and must keep one identity for
  // this shell lifetime; a lazy state initializer creates it without render-time ref IO.
  const [store] = useState(() => createHistoryPositionStore(router.history));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);

  const [index, branchEndIndex] = snapshot.split(':').map(Number);
  return { canGoBack: index > 0, canGoForward: index < branchEndIndex };
}
