import { useState, useSyncExternalStore } from 'react';
import { useRouter, type RouterHistory } from '@tanstack/react-router';

export type HistoryPosition = {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
};

/**
 * The history stack lives outside React, so it is read through `useSyncExternalStore` over the
 * router's own subscription. The snapshot is a string because it must be a stable value: a new
 * object each time would re-render forever.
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
