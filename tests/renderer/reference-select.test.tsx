// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReferenceSelect } from '../../src/features/references';
import type { AccountingApi, ReferenceDto, Result } from '../../src/shared/contracts';

// Ant Design's Select and Modal probe layout APIs jsdom doesn't implement; stub them the same way
// document-card-page.test.tsx does for its own Select-bearing form.
const getComputedStyleWithoutPseudoElements = window.getComputedStyle;
window.getComputedStyle = ((element: Element) => getComputedStyleWithoutPseudoElements(element)) as typeof window.getComputedStyle;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
});
class TestResizeObserver {
  public observe(): void { return undefined; }
  public unobserve(): void { return undefined; }
  public disconnect(): void { return undefined; }
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

const book: ReferenceDto = {
  id: 'book-1', name: 'Книга обліку №1', isActive: true,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

const archivedBook: ReferenceDto = {
  id: 'book-0', name: 'Книга обліку №0', isActive: false,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

// jsdom never fires real `transitionend`/`animationend` events, so Ant Design's exit motion (its
// close animation) never reaches the step where it unmounts the modal on its own; nudge it along
// by dispatching both event kinds on every element mid-motion until the dialog is gone.
// The `.ant-zoom`/`.ant-fade` selector below is the one sanctioned exception to "no querying by
// class name" (docs/rules/renderer.md): it drives a CSS animation event, not a query for rendered
// content, and there is no accessible alternative for "every element mid-motion".
async function closeModalMotion(): Promise<void> {
  await waitFor(() => {
    document.querySelectorAll('.ant-zoom, .ant-fade').forEach((element) => {
      fireEvent.transitionEnd(element);
      fireEvent.animationEnd(element);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

function installReferencesApi(references: Partial<AccountingApi['references']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documents: {}, documentTypes: {},
      references: { list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn(), ...references },
      data: {},
    } as unknown as AccountingApi,
  });
}

// The field is controlled by React Hook Form in production; this host stands in for that one
// responsibility only, so the test still observes the value the form would receive.
function BookField() {
  const [value, setValue] = useState('');
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ReferenceSelect
        kind="ACCOUNTING_BOOK"
        id="inventory-book-id"
        label="Книга обліку"
        createLabel="Створити книгу обліку"
        emptyMessage="Книг обліку ще немає"
        value={value}
        onChange={setValue}
        onBlur={() => undefined}
      />
      <output aria-label="Обрана книга">{value}</output>
    </QueryClientProvider>
  );
}

// This project runs Vitest without `globals: true` (see documents-page.test.tsx), so
// @testing-library/react's automatic afterEach cleanup never registers; call it explicitly.
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('ReferenceSelect', () => {
  it('explains an empty catalog the moment the field appears', async () => {
    // Catches a production change that shows a silent empty dropdown, leaving the user to guess
    // that nothing is wrong with the field and everything is wrong with the catalog (§8.7).
    installReferencesApi({ list: vi.fn(async () => ok([])) });

    render(<BookField />);

    await screen.findByText('Книг обліку ще немає');
    // No jest-dom in this project (see documents-page.test.tsx's `.disabled` convention); a
    // successful query already proves presence, so `.toBeTruthy()` is enough.
    expect(screen.getByRole('button', { name: 'Створити книгу обліку' })).toBeTruthy();
  });

  it('creates an entry from the field and selects it immediately', async () => {
    // Catches a production change that creates the entry but leaves the field empty, sending the
    // user back to re-open a dropdown for a value they just typed (§8.7).
    const created: ReferenceDto = { ...book, id: 'book-2', name: 'Книга обліку №2' };
    let catalog: readonly ReferenceDto[] = [];
    installReferencesApi({
      list: vi.fn(async () => ok(catalog)),
      create: vi.fn(async () => { catalog = [created]; return ok(created); }),
    });

    render(<BookField />);
    await screen.findByText('Книг обліку ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити книгу обліку' }));
    await userEvent.type(await screen.findByLabelText('Назва'), 'Книга обліку №2');
    await userEvent.click(screen.getByRole('button', { name: 'Створити' }));

    await waitFor(() => expect(screen.getByLabelText('Обрана книга').textContent).toBe('book-2'));
    await closeModalMotion();
    // The Select must resolve the id it now holds to the created entry's name, not echo the raw
    // id back at the user (antd 6 gives the current selection's display element the same `title`
    // as its label, the same accessible hook the "deactivated entry" test below uses for options).
    expect(screen.getByTitle('Книга обліку №2')).toBeTruthy();
    expect(screen.queryByText('Книг обліку ще немає')).toBeNull();
  });

  it('keeps the typed name on screen when creation is refused', async () => {
    // Catches a production change that closes the modal on failure, discarding what the user typed
    // — the same defect the specification forbids for forms (§9).
    installReferencesApi({
      list: vi.fn(async () => ok([])),
      create: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'REFERENCE_NAME_REQUIRED' as const, message: 'Назва довідникового запису є обов’язковою' },
      })),
    });

    render(<BookField />);
    await screen.findByText('Книг обліку ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити книгу обліку' }));
    await userEvent.type(await screen.findByLabelText('Назва'), 'Книга');
    await userEvent.click(screen.getByRole('button', { name: 'Створити' }));

    await screen.findByText('Назва довідникового запису є обов’язковою');
    expect((screen.getByLabelText('Назва') as HTMLInputElement).value).toBe('Книга');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('offers creation next to a non-empty catalog too', async () => {
    // Catches a production change that hides the create action once one entry exists, which would
    // make the second accounting book unreachable from the card that needs it.
    installReferencesApi({ list: vi.fn(async () => ok([book])) });

    render(<BookField />);

    await userEvent.click(await screen.findByLabelText('Книга обліку'));
    expect(await screen.findByRole('button', { name: 'Створити книгу обліку' })).toBeTruthy();
    expect(screen.queryByText('Книг обліку ще немає')).toBeNull();
  });

  it('shows a deactivated entry as an unselectable option', async () => {
    // Catches a production change that hides deactivated entries entirely, which would silently
    // blank the field on a card whose saved book was later deactivated.
    installReferencesApi({ list: vi.fn(async () => ok([archivedBook, book])) });

    render(<BookField />);

    await userEvent.click(await screen.findByLabelText('Книга обліку'));
    const deactivated = await screen.findByTitle('Книга обліку №0');
    expect(deactivated.getAttribute('aria-disabled')).toBe('true');
  });

  it('reports a failed catalog load without pretending the catalog is empty', async () => {
    // Catches a production change that renders a load failure as "нічого немає", which would push
    // the user to create a duplicate of an entry that already exists.
    installReferencesApi({ list: vi.fn(async () => Promise.reject(new Error('SQLite must not reach the renderer'))) });

    render(<BookField />);

    await screen.findByText('Не вдалося завантажити довідник');
    expect(screen.queryByText('Книг обліку ще немає')).toBeNull();
  });
});
