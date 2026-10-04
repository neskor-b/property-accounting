import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import type { OperationDraft } from '../../src/domain/operations';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { seedConfiguration } from '../support/seed-configuration';

const today = '2026-10-04';
const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

afterEach(() => {
  while (contexts.length > 0) {
    contexts.pop()?.close();
  }
  for (const directory of directories) {
    rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-term-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  const sqlite = context.sqlite;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES ('free-outgoing', 'Вибуття без підстави', 'OUTGOING', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
  `);
  const repository = new SqliteInventoryRepository(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => today,
  });
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
  );
  let sequence = 0;
  function addCard(name = 'Стіл'): string {
    sequence += 1;
    const id = `card-${sequence}`;
    sqlite
      .prepare(`INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor) VALUES (?, ?, ?, 'шт.', 1000)`)
      .run(id, `N-${sequence}`, name);
    return id;
  }
  async function post(
    cardId: string,
    input: { readonly typeId: string; readonly date: string; readonly state?: OperationDraft['state'] },
  ): Promise<void> {
    const holder = { locationId: 'loc-1', personId: null };
    const isIncoming = input.typeId === 'opening';
    const result = await operations.execute({
      operationTypeId: input.typeId,
      state: input.state ?? 'POSTED',
      operationDate: input.date,
      note: null,
      documentId: null,
      source: isIncoming ? null : holder,
      destination: isIncoming ? holder : null,
      lines: [{ inventoryItemId: cardId, quantityMilli: 1000 }],
    });
    if (!result.ok) {
      throw new Error(`post: ${result.error.code}`);
    }
  }
  return { sqlite, repository, addCard, post };
}

async function summaryOf(repository: SqliteInventoryRepository, id: string) {
  const page = await repository.search({ query: '', ids: [id], state: 'ALL', limit: 1, offset: 0 });
  return page.items[0];
}

describe('service term reads', () => {
  it('shows no term for a card without balance', async () => {
    const { repository, addCard } = setup();
    const id = addCard();

    expect(await summaryOf(repository, id)).toMatchObject({ serviceTerm: null, serviceTermText: 'не в експлуатації' });
  });

  it('counts from the receipt date', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceTermText: '1 рік 4 місяці 3 дні' });
    expect(await repository.getCard(id)).toMatchObject({
      serviceTermText: '1 рік 4 місяці 3 дні',
      serviceTerm: { years: 1, months: 4, days: 3, since: '2025-06-01', until: null, isManual: false },
    });
  });

  it('freezes on full write-off and restarts on a new receipt', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2024-01-01' });
    await post(id, { typeId: 'free-outgoing', date: '2025-01-01' });

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceTermText: '1 рік',
      serviceTerm: { until: '2025-01-01' },
    });

    await post(id, { typeId: 'opening', date: '2025-06-01' });

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceTermText: '1 рік 4 місяці 3 дні',
      serviceTerm: { since: '2025-06-01', until: null },
    });
  });

  it('ignores draft operations', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01', state: 'DRAFT' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceTerm: null });
  });

  it('applies a stored override of the current period', async () => {
    const { sqlite, repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    sqlite
      .prepare(`INSERT INTO inventory_item_service_overrides (inventory_item_id, period_start_date, served_since_date) VALUES (?, '2026-01-01', '2024-10-04')`)
      .run(id);

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceTermText: '2 роки',
      serviceTerm: { since: '2024-10-04', isManual: true },
    });
  });
});

describe('category reads', () => {
  it('reads the category name and filters by category', async () => {
    const { sqlite, repository, addCard } = setup();
    const categorized = addCard('Шафа');
    const plain = addCard('Стілець');
    sqlite.exec(`
      INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі');
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('${categorized}', 'cat-1');
    `);

    const all = await repository.search({ query: '', state: 'ALL', limit: 50, offset: 0 });
    expect(all.items.find((item) => item.id === categorized)).toMatchObject({ categoryId: 'cat-1', categoryName: 'Меблі' });
    expect(all.items.find((item) => item.id === plain)).toMatchObject({ categoryId: null, categoryName: null });

    const filtered = await repository.search({ query: '', categoryId: 'cat-1', state: 'ALL', limit: 50, offset: 0 });
    expect(filtered.items.map((item) => item.id)).toEqual([categorized]);

    const exported = await repository.listForExport({ query: '', categoryId: 'cat-1', state: 'ALL' });
    expect(exported.map((item) => item.id)).toEqual([categorized]);
  });
});
