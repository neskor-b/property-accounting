import { useVirtualizer } from '@tanstack/react-virtual';
import { Fragment, type ReactNode, type Ref, useImperativeHandle, useRef } from 'react';
import styles from './LongList.module.css';
import { isLongList, LONG_LIST_HEIGHT } from './long-list-policy';

export type LongListHandle = {
  /** Scrolls row `index` into view and focuses the element with `focusElementId` once it is rendered. */
  revealRow(index: number, focusElementId: string): void;
};

type LongListProps = {
  readonly count: number;
  readonly getRowKey: (index: number) => string;
  readonly estimateRowHeight: number;
  readonly renderRow: (index: number) => ReactNode;
  readonly ref?: Ref<LongListHandle>;
};

const OVERSCAN_ROWS = 8;

/**
 * A list of rows that are not an Ant Design `Table`. Up to the long-list threshold it renders every
 * row in a plain `div`; above it only the visible rows, in a scroll container of the long-list
 * height. Rows are measured, so `estimateRowHeight` only has to be close. The state of a row that
 * scrolls out of view must live outside the row (the form, the route) — an unmounted row loses
 * its local state. `ref.revealRow` scrolls a row into view and focuses one of its controls.
 */
export function LongList({ count, getRowKey, estimateRowHeight, renderRow, ref }: LongListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const long = isLongList(count);
  // The virtualizer's functions are read only during render and in the handle below, never memoized.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateRowHeight,
    getItemKey: getRowKey,
    overscan: OVERSCAN_ROWS,
    enabled: long,
  });

  useImperativeHandle(ref, () => ({
    revealRow(index, focusElementId) {
      if (long) {
        virtualizer.scrollToIndex(index, { align: 'center' });
        // The row mounts after the scroll is applied; two frames cover the measure-then-render pass.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => document.getElementById(focusElementId)?.focus());
        });
        return;
      }
      const element = document.getElementById(focusElementId);
      element?.scrollIntoView({ block: 'center' });
      element?.focus();
    },
  }));

  if (!long) {
    return (
      <div>
        {Array.from({ length: count }, (_, index) => (
          <Fragment key={getRowKey(index)}>{renderRow(index)}</Fragment>
        ))}
      </div>
    );
  }

  return (
    <div ref={scrollRef} className={styles.scroll} style={{ height: LONG_LIST_HEIGHT }}>
      <div className={styles.canvas} style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            className={styles.row}
            style={{ transform: `translateY(${row.start}px)` }}
          >
            {renderRow(row.index)}
          </div>
        ))}
      </div>
    </div>
  );
}
