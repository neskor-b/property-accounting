// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterDrawer } from '../../src/renderer/lib/components/FilterDrawer';

// Ant Design's Drawer probes layout APIs jsdom doesn't implement; stub them.
const getComputedStyleWithoutPseudoElements = window.getComputedStyle;
window.getComputedStyle = ((element: Element) =>
  getComputedStyleWithoutPseudoElements(element)) as typeof window.getComputedStyle;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});
class TestResizeObserver {
  public observe(): void {
    return undefined;
  }
  public unobserve(): void {
    return undefined;
  }
  public disconnect(): void {
    return undefined;
  }
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

// jsdom never fires real `transitionend`/`animationend` events, so Ant Design's exit motion
// (its close animation) never reaches the step where it unmounts the drawer on its own; nudge
// it along by dispatching both event kinds on every element mid-motion until the dialog is gone.
async function closeDrawerMotion(): Promise<void> {
  await waitFor(() => {
    document.querySelectorAll('.ant-drawer, .ant-zoom, .ant-fade').forEach((element) => {
      fireEvent.transitionEnd(element);
      fireEvent.animationEnd(element);
    });
    // Drawer removes itself from the DOM after animation completes.
    if (screen.queryByRole('dialog') === null) {
      return;
    }
    throw new Error('Drawer still in DOM');
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FilterDrawer', () => {
  it('opens the drawer and calls onOpen before children become visible', async () => {
    // Catches a production change that delays onOpen until an effect, creating a second owner
    // of the draft state (docs/rules/renderer.md §6b). Tests call order by tracking when the
    // child component actually renders vs. when onOpen fires. If onOpen were in a useEffect,
    // the child would render first (opening the Drawer), then the effect would fire (wrong
    // order). By comparing actual render order, we prove onOpen is synchronous in the handler.
    const callOrder: string[] = [];

    function ProbeChild() {
      callOrder.push('children-rendered');
      return <div>Filter content</div>;
    }

    const onOpen = vi.fn(() => {
      callOrder.push('onOpen');
    });
    const onApply = vi.fn();
    const onCancel = vi.fn();

    render(
      <FilterDrawer
        title="Фільтри"
        onOpen={onOpen}
        onApply={onApply}
        onCancel={onCancel}
      >
        <ProbeChild />
      </FilterDrawer>
    );

    // Clear callOrder from initial render (drawer is closed, so ProbeChild doesn't run yet)
    callOrder.length = 0;

    // Click the Фільтри button to open the drawer
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // onOpen must have been called (once) in the click handler
    expect(onOpen).toHaveBeenCalledTimes(1);

    // The child is now rendered (visible in Drawer)
    expect(screen.getByText('Filter content')).toBeTruthy();

    // Verify call order: onOpen fires in the handler (before state update), then the
    // state update triggers a re-render that calls the child. So onOpen must come first.
    // If onOpen were delayed to a useEffect, the child would render when the Drawer opens
    // (during state commit), then the effect would fire, producing wrong order.
    expect(callOrder).toEqual(['onOpen', 'children-rendered']);
  });

  it('closes the drawer and calls onApply when Застосувати is clicked', async () => {
    // Catches a production change that doesn't apply filters or doesn't close the drawer.
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();

    render(
      <FilterDrawer
        title="Фільтри"
        onOpen={onOpen}
        onApply={onApply}
        onCancel={onCancel}
      >
        <div>Filter content</div>
      </FilterDrawer>
    );

    // Open the drawer
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // Verify the drawer is open by checking for the content and the dialog
    expect(screen.getByText('Filter content')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();

    // Click Застосувати
    const applyButton = screen.getByRole('button', { name: 'Застосувати' });
    await userEvent.click(applyButton);

    // Verify onApply was called
    expect(onApply).toHaveBeenCalledTimes(1);

    // Close the drawer animation
    await closeDrawerMotion();

    // Verify the drawer is closed
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the drawer and calls onCancel when Скасувати is clicked', async () => {
    // Catches a production change that doesn't cancel filters or doesn't close the drawer.
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();

    render(
      <FilterDrawer
        title="Фільтри"
        onOpen={onOpen}
        onApply={onApply}
        onCancel={onCancel}
      >
        <div>Filter content</div>
      </FilterDrawer>
    );

    // Open the drawer
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // Click Скасувати
    const cancelButton = screen.getByRole('button', { name: 'Скасувати' });
    await userEvent.click(cancelButton);

    // Verify onCancel was called
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Close the drawer animation
    await closeDrawerMotion();

    // Verify the drawer is closed
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the drawer and calls onCancel when the close button (×) is clicked', async () => {
    // Catches a production change that doesn't call onCancel when closing via the × button,
    // leaving the draft state out of sync with the route.
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();

    render(
      <FilterDrawer
        title="Фільтри"
        onOpen={onOpen}
        onApply={onApply}
        onCancel={onCancel}
      >
        <div>Filter content</div>
      </FilterDrawer>
    );

    // Open the drawer
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // Find and click the close button (×). We set the aria-label to "Закрити" in the component.
    const closeButton = screen.getByRole('button', { name: 'Закрити' });
    await userEvent.click(closeButton);

    // Verify onCancel was called
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Close the drawer animation
    await closeDrawerMotion();

    // Verify the drawer is closed
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calls onOpen again when reopening after close, enabling draft seeding without an effect', async () => {
    // Catches a production change that skips onOpen on reopen, which would require an effect to
    // seed the draft from the route — a second owner of one value (docs/rules/renderer.md §6b).
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();

    render(
      <FilterDrawer
        title="Фільтри"
        onOpen={onOpen}
        onApply={onApply}
        onCancel={onCancel}
      >
        <div>Filter content</div>
      </FilterDrawer>
    );

    // First open
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
    expect(onOpen).toHaveBeenCalledTimes(1);

    // Close via Скасувати
    await userEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    await closeDrawerMotion();

    // Verify the drawer is closed
    expect(screen.queryByRole('dialog')).toBeNull();

    // Reopen
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // Verify onOpen was called a second time
    expect(onOpen).toHaveBeenCalledTimes(2);

    // Verify the drawer is open again
    expect(screen.getByText('Filter content')).toBeTruthy();
  });
});
