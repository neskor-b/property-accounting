import { createHash, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { TemplateAutofillQueries } from '../../src/application/document-templates/template-autofill-queries';
import { TemplateCommands } from '../../src/application/document-templates/template-commands';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDocumentTemplateReader } from '../../src/infrastructure/database/document-templates/sqlite-document-template-reader';
import { SqliteTemplateAutofillReader } from '../../src/infrastructure/database/document-templates/sqlite-template-autofill-reader';
import { SqliteTemplateWriter } from '../../src/infrastructure/database/document-templates/sqlite-template-writer';
import { SqliteInventoryReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-reader';
import { SqliteResponsiblePeopleReader } from '../../src/infrastructure/database/responsible-people/sqlite-responsible-people-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import { buildDocx, paragraph } from '../support/docx-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

const templateId = 'template-1';
const documentId = 'doc-d';
const lonelyDocumentId = 'doc-lonely';
const today = '2026-10-22';

type Holder = { readonly locationId: string; readonly personId: string | null };

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive)
    VALUES ('transfer-b', 'Передача між складами', 'TRANSFER'),
           ('commission', 'Введення в експлуатацію', 'COMMISSION'),
           ('decommission', 'Повернення на зберігання', 'DECOMMISSION');
    INSERT INTO locations (id, name) VALUES ('loc-store', 'Склад'), ('loc-unit', 'Підрозділ');
    INSERT INTO responsible_people (id, name) VALUES ('person-a', 'Іваненко'), ('person-b', 'Петренко');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
    VALUES ('item-1', 'INV-1', 'Стіл', 'шт.', 1000), ('item-2', 'INV-2', 'Лампа', 'шт.', 500);
    INSERT INTO documents (id, document_type_id, status_id, document_date)
    VALUES ('${documentId}', 'demand-invoice', 'drafted', '2026-10-01'),
           ('${lonelyDocumentId}', 'demand-invoice', 'drafted', NULL),
           ('doc-act', 'transfer-act', 'drafted', NULL);
  `);

  const engine = new DocxtemplaterTemplateEngine();
  const transactions = new SqliteTransactionRunner(sqlite);
  const templates = new TemplateCommands(transactions, new SqliteTemplateWriter(), engine, {
    createId: () => templateId,
    sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  });
  const imported = await templates.import({
    fileName: 'Акт.docx',
    bytes: buildDocx(
      paragraph('Здав: {Здав}') +
        paragraph('Місце: {Склад}') +
        paragraph('Дата: {Дата}') +
        paragraph('{#Позиції}') +
        paragraph('{Назва} {Кількість}') +
        paragraph('{/Позиції}'),
    ),
  });
  if (!imported.ok) throw new Error(imported.error.code);
  const kinds = [
    { list: null, name: 'Здав', kind: 'RESPONSIBLE_PERSON', role: { newRoleName: 'Здав' } },
    { list: null, name: 'Склад', kind: 'LOCATION', role: null },
    { list: null, name: 'Дата', kind: 'DATE', role: null },
    { list: 'Позиції', name: 'Назва', kind: 'INVENTORY_NAME', role: null },
    { list: 'Позиції', name: 'Кількість', kind: 'OPERATION_QUANTITY', role: null },
  ] as const;
  for (const setting of kinds) {
    const saved = await templates.setFieldKind({ templateId, attributeId: null, ...setting });
    if (!saved.ok) throw new Error(`${setting.name}: ${saved.error.code}`);
  }
  const { id: roleId } = sqlite
    .prepare('SELECT id FROM document_template_roles WHERE template_id = ?')
    .get(templateId) as { id: string };

  let createdSequence = 0;
  function operation(input: {
    readonly typeId: string;
    readonly state: 'DRAFT' | 'POSTED';
    readonly date: string;
    readonly source: Holder | null;
    readonly destination: Holder | null;
    readonly lines: readonly {
      readonly itemId: string;
      readonly quantityMilli: number;
      readonly servedSince?: string;
    }[];
    readonly documents?: readonly string[];
  }): string {
    const id = randomUUID();
    createdSequence += 1;
    const createdAt = `2026-10-10T10:00:${String(createdSequence).padStart(2, '0')}.000Z`;
    sqlite
      .prepare(
        `INSERT INTO operations (
           id, operation_type_id, state, operation_date,
           source_location_id, source_person_id, destination_location_id, destination_person_id,
           posted_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.typeId,
        input.state,
        input.date,
        input.source?.locationId ?? null,
        input.source?.personId ?? null,
        input.destination?.locationId ?? null,
        input.destination?.personId ?? null,
        input.state === 'POSTED' ? createdAt : null,
        createdAt,
        createdAt,
      );
    for (const basisDocumentId of input.documents ?? [documentId])
      sqlite
        .prepare('INSERT INTO operation_basis_documents (operation_id, document_id) VALUES (?, ?)')
        .run(id, basisDocumentId);
    const insertLine = sqlite.prepare(
      `INSERT INTO operation_lines (
         id, operation_id, inventory_item_id, quantity_milli, served_since, created_at
       ) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    input.lines.forEach((line, index) =>
      insertLine.run(
        `${id}-line-${String(index).padStart(4, '0')}`,
        id,
        line.itemId,
        line.quantityMilli,
        line.servedSince ?? null,
        createdAt,
      ),
    );
    return id;
  }

  let generatedSequence = 0;
  function generatedFile(input: { readonly operationId: string; readonly createdAt: string }) {
    generatedSequence += 1;
    const id = `generated-${generatedSequence}`;
    sqlite
      .prepare(
        `INSERT INTO generated_documents (
           id, template_id, template_name, document_id, title, file_name, file_bytes,
           input_values, created_at, updated_at
         ) VALUES (?, ?, 'Акт', ?, 'Акт', 'Акт.docx', x'00', '{"fields":{},"lists":{}}', ?, ?)`,
      )
      .run(id, templateId, documentId, input.createdAt, input.createdAt);
    sqlite
      .prepare(
        'INSERT INTO generated_document_operations (generated_document_id, operation_id) VALUES (?, ?)',
      )
      .run(id, input.operationId);
  }

  const queries = new TemplateAutofillQueries(
    new SqliteDocumentTemplateReader(sqlite),
    new SqliteTemplateAutofillReader(sqlite),
    new SqliteInventoryReader(sqlite),
    new SqliteResponsiblePeopleReader(sqlite),
    engine,
    () => today,
  );
  return { sqlite, queries, roleId, operation, generatedFile };
}

const store = (personId: string | null): Holder => ({ locationId: 'loc-store', personId });
const unit = (personId: string | null): Holder => ({ locationId: 'loc-unit', personId });

describe('TemplateAutofillQueries.forDocument', () => {
  it('returns the operations of the document ranked newest first with targets, holders and line items', async () => {
    const { queries, roleId, operation } = await fixture();
    const outgoingId = operation({
      typeId: 'write-off',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-a'),
      destination: null,
      lines: [
        { itemId: 'item-1', quantityMilli: 3000 },
        { itemId: 'item-2', quantityMilli: 1500 },
      ],
    });
    // Newer, but nobody holds either side, so «Здав» stays MISSING and the coverage is lower.
    const transferId = operation({
      typeId: 'issue-to-unit',
      state: 'DRAFT',
      date: '2026-10-05',
      source: store(null),
      destination: unit(null),
      lines: [{ itemId: 'item-2', quantityMilli: 1000 }],
    });

    const result = await queries.forDocument({ templateId, documentId });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.documentDate).toBe('2026-10-01');
    expect(result.value.operations.map((entry) => entry.id)).toEqual([transferId, outgoingId]);
    const [transfer, outgoing] = result.value.operations;
    expect(outgoing).toMatchObject({
      operationTypeId: 'write-off',
      operationTypeName: 'Списання',
      primitive: 'OUTGOING',
      state: 'POSTED',
      operationDate: '2026-10-02',
      createdAt: '2026-10-10T10:00:01.000Z',
      holders: [
        {
          side: 'SOURCE',
          locationId: 'loc-store',
          locationName: 'Склад',
          person: { id: 'person-a', name: 'Іваненко' },
        },
      ],
      roles: [{ roleId, status: 'FILLED', options: ['SOURCE'], chosen: 'SOURCE' }],
      locationFields: [{ name: 'Склад', status: 'FILLED', chosen: 'SOURCE' }],
      dateFields: [{ name: 'Дата', status: 'FILLED', chosen: 'OPERATION_DATE' }],
      inventory: null,
      lists: [{ list: 'Позиції', status: 'FILLED' }],
      coverage: { filled: 4, choose: 0, total: 4 },
    });
    expect(outgoing.lines).toHaveLength(2);
    expect(outgoing.lines[0]).toMatchObject({
      item: { id: 'item-1', nomenclatureNumber: 'INV-1', name: 'Стіл' },
      quantityMilli: 3000,
    });
    expect(outgoing.lines[1]).toMatchObject({
      item: { nomenclatureNumber: 'INV-2' },
      quantityMilli: 1500,
    });
    expect(transfer).toMatchObject({
      primitive: 'TRANSFER',
      state: 'DRAFT',
      createdAt: '2026-10-10T10:00:02.000Z',
      holders: [
        { side: 'SOURCE', locationName: 'Склад', person: null },
        { side: 'DESTINATION', locationName: 'Підрозділ', person: null },
      ],
      roles: [{ status: 'MISSING', chosen: null }],
      locationFields: [{ status: 'CHOOSE', options: ['SOURCE', 'DESTINATION'], chosen: null }],
      coverage: { filled: 2, choose: 1, total: 4 },
    });
  });

  it('ignores the last generated source and puts the newest operation first', async () => {
    const { queries, operation, generatedFile } = await fixture();
    const outgoingId = operation({
      typeId: 'write-off',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-a'),
      destination: null,
      lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
    });
    const transferId = operation({
      typeId: 'issue-to-unit',
      state: 'DRAFT',
      date: '2026-10-01',
      source: store(null),
      destination: unit(null),
      lines: [],
    });
    generatedFile({ operationId: outgoingId, createdAt: '2026-10-11T09:00:00.000Z' });
    generatedFile({ operationId: transferId, createdAt: '2026-10-12T09:00:00.000Z' });

    const result = await queries.forDocument({ templateId, documentId });

    expect(result.ok && result.value.operations.map((entry) => entry.id)).toEqual([
      outgoingId,
      transferId,
    ]);
  });

  it('returns the operations a document is the second basis of', async () => {
    const { queries, operation } = await fixture();
    const operationId = operation({
      typeId: 'issue-to-unit',
      state: 'POSTED',
      date: '2026-10-05',
      source: { locationId: 'loc-store', personId: null },
      destination: { locationId: 'loc-unit', personId: 'person-a' },
      lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
      documents: [documentId, 'doc-act'],
    });
    const result = await queries.forDocument({ templateId, documentId: 'doc-act' });
    expect(result).toMatchObject({ ok: true, value: { operations: [{ id: operationId }] } });
  });

  it('returns no operations for a document that is no operation basis', async () => {
    const { queries } = await fixture();
    expect(await queries.forDocument({ templateId, documentId: lonelyDocumentId })).toEqual({
      ok: true,
      value: { documentDate: null, asOf: today, operations: [] },
    });
  });

  it('refuses an unknown document with CATALOG_RECORD_NOT_FOUND', async () => {
    const { queries } = await fixture();
    expect(await queries.forDocument({ templateId, documentId: 'doc-missing' })).toEqual({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: 'Документ не знайдено',
        recordType: 'DOCUMENT',
        recordId: 'doc-missing',
      },
    });
  });

  it('refuses an unknown template with TEMPLATE_NOT_FOUND', async () => {
    const { queries } = await fixture();
    expect(await queries.forDocument({ templateId: 'template-missing', documentId })).toMatchObject(
      { ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } },
    );
  });

  it('resolves a deactivated person and an archived card of an operation', async () => {
    const { sqlite, queries, operation } = await fixture();
    operation({
      typeId: 'write-off',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-b'),
      destination: null,
      lines: [{ itemId: 'item-2', quantityMilli: 2000 }],
    });
    sqlite.exec(`
      UPDATE responsible_people SET is_active = 0 WHERE id = 'person-b';
      UPDATE inventory_items SET is_active = 0 WHERE id = 'item-2';
    `);

    const result = await queries.forDocument({ templateId, documentId });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [entry] = result.value.operations;
    expect(entry.holders[0].person).toMatchObject({ id: 'person-b', isActive: false });
    expect(entry.roles[0]).toMatchObject({ status: 'FILLED', chosen: 'SOURCE' });
    expect(entry.lines[0].item).toMatchObject({ id: 'item-2', isActive: false });
  });

  it('reads the cards of an operation with 250 lines', async () => {
    const { sqlite, queries, operation } = await fixture();
    const itemIds = Array.from(
      { length: 250 },
      (_, index) => `bulk-${String(index).padStart(3, '0')}`,
    );
    const insertItem = sqlite.prepare(
      `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
       VALUES (?, ?, 'Стілець', 'шт.', 100)`,
    );
    itemIds.forEach((id) => insertItem.run(id, `N-${id}`));
    operation({
      typeId: 'write-off',
      state: 'DRAFT',
      date: '2026-10-02',
      source: store('person-a'),
      destination: null,
      lines: itemIds.map((itemId) => ({ itemId, quantityMilli: 1000 })),
    });

    const result = await queries.forDocument({ templateId, documentId });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { lines } = result.value.operations[0];
    expect(lines).toHaveLength(250);
    expect(lines.map((line) => line.item.id)).toEqual(itemIds);
    expect(lines.map((line) => line.item.nomenclatureNumber)).toEqual(
      itemIds.map((id) => `N-${id}`),
    );
  });

  it('applies saved choices of the same operation type only', async () => {
    const { sqlite, queries, roleId, operation } = await fixture();
    const typeA = operation({
      typeId: 'issue-to-unit',
      state: 'DRAFT',
      date: '2026-10-02',
      source: store('person-a'),
      destination: unit('person-b'),
      lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
    });
    const typeB = operation({
      typeId: 'transfer-b',
      state: 'DRAFT',
      date: '2026-10-01',
      source: store('person-a'),
      destination: unit('person-b'),
      lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
    });
    sqlite
      .prepare(
        `INSERT INTO document_template_role_sides (role_id, operation_type_id, side)
         VALUES (?, 'issue-to-unit', 'DESTINATION')`,
      )
      .run(roleId);
    sqlite
      .prepare(
        `INSERT INTO document_template_field_sources (template_id, operation_type_id, field_name, source)
         VALUES (?, 'issue-to-unit', 'Склад', 'DESTINATION')`,
      )
      .run(templateId);

    const result = await queries.forDocument({ templateId, documentId });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = new Map(result.value.operations.map((entry) => [entry.id, entry]));
    expect(byId.get(typeA)).toMatchObject({
      roles: [{ status: 'FILLED', chosen: 'DESTINATION', fromSavedChoice: true }],
      locationFields: [{ status: 'FILLED', chosen: 'DESTINATION', fromSavedChoice: true }],
    });
    expect(byId.get(typeB)).toMatchObject({
      roles: [{ status: 'CHOOSE', chosen: null, fromSavedChoice: false }],
      locationFields: [{ status: 'CHOOSE', chosen: null, fromSavedChoice: false }],
    });
  });

  it('reports a closed connection as storage failure', async () => {
    const { sqlite, queries } = await fixture();
    sqlite.close();
    expect(await queries.forDocument({ templateId, documentId })).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });
});

describe('TemplateAutofillQueries.forDocument line service', () => {
  async function serviceOf(input: Parameters<Awaited<ReturnType<typeof fixture>>['operation']>[0]) {
    const { queries, operation } = await fixture();
    operation(input);
    const result = await queries.forDocument({ templateId, documentId });
    if (!result.ok) throw new Error(result.error.code);
    return result.value.operations[0].lines.map((line) => line.service);
  }

  it('reads the day of the answer once for the whole response', async () => {
    const { queries, operation } = await fixture();
    operation({
      typeId: 'write-off',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-a'),
      destination: null,
      lines: [{ itemId: 'item-1', quantityMilli: 1000, servedSince: '2024-07-17' }],
    });
    const result = await queries.forDocument({ templateId, documentId });
    expect(result.ok && result.value.asOf).toBe(today);
  });

  it('keeps two shares of one card with different dates apart, each with its own texts', async () => {
    const { queries, operation } = await fixture();
    operation({
      typeId: 'write-off',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-a'),
      destination: null,
      lines: [
        { itemId: 'item-1', quantityMilli: 1000, servedSince: '2024-07-17' },
        { itemId: 'item-1', quantityMilli: 1000, servedSince: '2026-10-22' },
        { itemId: 'item-1', quantityMilli: 1000 },
      ],
    });
    const result = await queries.forDocument({ templateId, documentId });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { lines } = result.value.operations[0];
    expect(new Set(lines.map((line) => line.lineId)).size).toBe(3);
    expect(lines.map((line) => line.service)).toEqual([
      { servedSince: '2024-07-17', start: '17.07.2024', term: '2 роки 3 місяці 5 днів' },
      { servedSince: '2026-10-22', start: '22.10.2026', term: '0 днів' },
      { servedSince: null, start: '', term: '' },
    ]);
  });

  it('starts a commissioned share on the operation date', async () => {
    expect(
      await serviceOf({
        typeId: 'commission',
        state: 'POSTED',
        date: '2026-10-05',
        source: store('person-a'),
        destination: null,
        lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
      }),
    ).toEqual([{ servedSince: '2026-10-05', start: '05.10.2026', term: '17 днів' }]);
  });

  it('keeps the date of the share a decommission returns to storage', async () => {
    expect(
      await serviceOf({
        typeId: 'decommission',
        state: 'POSTED',
        date: '2026-10-05',
        source: store('person-a'),
        destination: null,
        lines: [{ itemId: 'item-1', quantityMilli: 1000, servedSince: '2024-07-17' }],
      }),
    ).toEqual([{ servedSince: '2024-07-17', start: '17.07.2024', term: '2 роки 3 місяці 5 днів' }]);
  });

  it('reads two empty texts for a share kept in storage', async () => {
    expect(
      await serviceOf({
        typeId: 'write-off',
        state: 'POSTED',
        date: '2026-10-02',
        source: store('person-a'),
        destination: null,
        lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
      }),
    ).toEqual([{ servedSince: null, start: '', term: '' }]);
  });

  it('carries the line date of an incoming share', async () => {
    expect(
      await serviceOf({
        typeId: 'receipt-external',
        state: 'POSTED',
        date: '2026-10-02',
        source: null,
        destination: store('person-a'),
        lines: [{ itemId: 'item-1', quantityMilli: 1000, servedSince: '2025-01-05' }],
      }),
    ).toEqual([
      { servedSince: '2025-01-05', start: '05.01.2025', term: '1 рік 9 місяців 17 днів' },
    ]);
  });

  it('keeps the date of a share a posted transfer moved away entirely', async () => {
    const { queries, operation, sqlite } = await fixture();
    operation({
      typeId: 'issue-to-unit',
      state: 'POSTED',
      date: '2026-10-02',
      source: store('person-a'),
      destination: unit('person-b'),
      lines: [{ itemId: 'item-1', quantityMilli: 1000, servedSince: '2024-07-17' }],
    });
    expect(sqlite.prepare('SELECT COUNT(*) AS total FROM balances').get()).toEqual({ total: 0 });
    const result = await queries.forDocument({ templateId, documentId });
    expect(result.ok && result.value.operations[0].lines[0].service).toEqual({
      servedSince: '2024-07-17',
      start: '17.07.2024',
      term: '2 роки 3 місяці 5 днів',
    });
  });

  it('reads 0 днів for a draft commission dated after today', async () => {
    expect(
      await serviceOf({
        typeId: 'commission',
        state: 'DRAFT',
        date: '2026-12-01',
        source: store('person-a'),
        destination: null,
        lines: [{ itemId: 'item-1', quantityMilli: 1000 }],
      }),
    ).toEqual([{ servedSince: '2026-12-01', start: '01.12.2026', term: '0 днів' }]);
  });
});
