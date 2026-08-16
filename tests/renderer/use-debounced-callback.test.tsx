// @vitest-environment jsdom

import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedCallback } from '../../src/renderer/lib/use-debounced-callback';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useDebouncedCallback', () => {
  it('runs once after the dependencies stop changing', () => {
    // Catches a production change that fires a request per keystroke.
    const run = vi.fn();
    const { rerender } = renderHook(
      ({ value }: { readonly value: string }) => useDebouncedCallback(() => run(value), 300, [value]),
      { initialProps: { value: 'Н' } },
    );

    rerender({ value: 'Но' });
    rerender({ value: 'Ноу' });
    vi.advanceTimersByTime(299);
    expect(run).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('Ноу');
  });

  it('does not run after unmount', () => {
    // Catches a production change that leaves a timer setting state on an unmounted screen.
    const run = vi.fn();
    const { unmount } = renderHook(() => useDebouncedCallback(run, 300, ['ключ']));

    unmount();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });
});
