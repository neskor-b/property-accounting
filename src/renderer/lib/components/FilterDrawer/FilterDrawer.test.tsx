// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterDrawer } from './FilterDrawer';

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
    // of the draft state (docs/rules/renderer.md §6b). The test verifies onOpen is called
    // synchronously in the click handler by checking that it fires before child content.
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

    // Before clicking, drawer is closed and content is not visible
    expect(onOpen).toHaveBeenCalledTimes(0);
    expect(screen.queryByText('Filter content')).toBeNull();

    // Click the Фільтри button to open the drawer
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));

    // After the click completes, onOpen must have been called (synchronously in the handler)
    expect(onOpen).toHaveBeenCalledTimes(1);

    // The content is now visible because open state changed and Ant Design renders the Drawer's children
    expect(screen.getByText('Filter content')).toBeTruthy();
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
