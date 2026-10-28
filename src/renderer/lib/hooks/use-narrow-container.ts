import { useState, type RefCallback } from 'react';

/**
 * Tells whether the element the returned ref is attached to is narrower than `maxWidth` CSS pixels,
 * following its size as it changes. Re-renders only when the answer flips, so a part can switch to
 * a compact layout by the width of its own container — a modal, a column — not of the window.
 * `false` until the element is measured.
 */
export function useNarrowContainer<Element extends HTMLElement>(
  maxWidth: number,
): readonly [RefCallback<Element>, boolean] {
  const [isNarrow, setIsNarrow] = useState(false);
  const ref: RefCallback<Element> = (element) => {
    if (element === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setIsNarrow(entry.contentRect.width < maxWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  };
  return [ref, isNarrow];
}
