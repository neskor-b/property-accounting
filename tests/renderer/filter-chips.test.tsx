// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterChips } from '../../src/renderer/lib/components/FilterChips';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FilterChips', () => {
  it('renders nothing when chips array is empty', () => {
    const { container } = render(
      <FilterChips chips={[]} onClearAll={vi.fn()} />
    );

    // Verify that the component renders no DOM nodes at all
    expect(container.firstChild).toBeNull();
  });

  it('renders each chip with its label', () => {
    const chips = [
      { key: 'book-1', label: 'Книга: №7', onRemove: vi.fn() },
      { key: 'warehouse-1', label: 'Склад: Основний', onRemove: vi.fn() },
    ];

    render(
      <FilterChips chips={chips} onClearAll={vi.fn()} />
    );

    expect(screen.getByText('Книга: №7')).toBeTruthy();
    expect(screen.getByText('Склад: Основний')).toBeTruthy();
  });

  it('calls onRemove for a specific chip when that chip is closed', async () => {
    const onRemove1 = vi.fn();
    const onRemove2 = vi.fn();
    const chips = [
      { key: 'chip-1', label: 'Фільтр 1', onRemove: onRemove1 },
      { key: 'chip-2', label: 'Фільтр 2', onRemove: onRemove2 },
    ];

    render(
      <FilterChips chips={chips} onClearAll={vi.fn()} />
    );

    // Find and click the close button for the first chip
    // The close button should have an aria-label "Видалити"
    const closeButtons = screen.getAllByRole('button', { name: 'Видалити' });
    expect(closeButtons).toHaveLength(2);

    // Click the first close button
    await userEvent.click(closeButtons[0]);

    // Verify only the first chip's onRemove was called
    expect(onRemove1).toHaveBeenCalledTimes(1);
    expect(onRemove2).not.toHaveBeenCalled();
  });

  it('calls onRemove only for the correct chip when multiple chips have close buttons', async () => {
    const onRemove1 = vi.fn();
    const onRemove2 = vi.fn();
    const onRemove3 = vi.fn();
    const chips = [
      { key: 'chip-1', label: 'Чіп 1', onRemove: onRemove1 },
      { key: 'chip-2', label: 'Чіп 2', onRemove: onRemove2 },
      { key: 'chip-3', label: 'Чіп 3', onRemove: onRemove3 },
    ];

    render(
      <FilterChips chips={chips} onClearAll={vi.fn()} />
    );

    const closeButtons = screen.getAllByRole('button', { name: 'Видалити' });

    // Click the second close button
    await userEvent.click(closeButtons[1]);

    // Verify only the second chip's onRemove was called
    expect(onRemove1).not.toHaveBeenCalled();
    expect(onRemove2).toHaveBeenCalledTimes(1);
    expect(onRemove3).not.toHaveBeenCalled();
  });

  it('calls onClearAll when Скинути все button is clicked', async () => {
    const onClearAll = vi.fn();
    const chips = [
      { key: 'chip-1', label: 'Фільтр 1', onRemove: vi.fn() },
    ];

    render(
      <FilterChips chips={chips} onClearAll={onClearAll} />
    );

    const clearAllButton = screen.getByRole('button', { name: 'Скинути все' });
    await userEvent.click(clearAllButton);

    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('does not render Скинути все button when chips array is empty', () => {
    render(
      <FilterChips chips={[]} onClearAll={vi.fn()} />
    );

    expect(screen.queryByRole('button', { name: 'Скинути все' })).toBeNull();
  });
});
