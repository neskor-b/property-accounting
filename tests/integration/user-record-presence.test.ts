import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteUserRecordPresence } from '../../src/infrastructure/database/data/sqlite-user-record-presence';
import { TemplateCommands } from '../../src/application/document-templates/template-commands';
import { SqliteTemplateWriter } from '../../src/infrastructure/database/document-templates/sqlite-template-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import { createHash, randomUUID } from 'node:crypto';
import { createDocuments } from '../support/create-documents';
import { createDocumentTypeCommands } from '../support/document-type-commands';
import { createInventory } from '../support/create-inventory';
import { createOperationTypeCommands } from '../support/operation-type-commands';
import { createReferences } from '../support/create-references';
import { buildDocx, paragraph } from '../support/docx-fixture';

let directory: string;
let context: DatabaseContext;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'user-record-presence-'));
  context = openDatabase(join(directory, 'working.sqlite'));
});

afterEach(() => {
  if (context.sqlite.open) context.sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});

function must<Value>(result: { ok: true; value: Value } | { ok: false; error: unknown }): Value {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const presence = () => new SqliteUserRecordPresence(context.sqlite).hasUserRecords();

const noRequirements = {
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
};

const creators: Record<string, () => Promise<void>> = {
  location: async () => {
    must(
      await createReferences(context.sqlite).commands.create({ kind: 'LOCATION', name: 'Склад' }),
    );
  },
  'responsible person': async () => {
    must(
      await createReferences(context.sqlite).commands.create({
        kind: 'RESPONSIBLE_PERSON',
        name: 'Іваненко',
      }),
    );
  },
  'accounting book': async () => {
    must(
      await createReferences(context.sqlite).commands.create({
        kind: 'ACCOUNTING_BOOK',
        name: 'Книга',
      }),
    );
  },
  'document status': async () => {
    must(await createReferences(context.sqlite).commands.create({ kind: 'STATUS', name: 'Нове' }));
  },
  'document type': async () => {
    must(
      await createDocumentTypeCommands(context.sqlite).create({
        name: 'Заявка',
        causesMovement: false,
        requirements: noRequirements,
      }),
    );
  },
  'operation type': async () => {
    must(
      await createOperationTypeCommands(context.sqlite).create({
        name: 'Надходження',
        primitive: 'INCOMING',
        basisDocumentRequired: false,
      }),
    );
  },
  'inventory card': async () => {
    must(
      await createInventory(context.sqlite).commands.create({
        nomenclatureNumber: '1',
        inventoryNumber: null,
        name: 'Стіл',
        unit: 'шт',
        unitPriceMinor: 100,
        bookId: null,
        sheet: '',
        categoryId: null,
        sourceId: null,
        attachedDocumentId: null,
      }),
    );
  },
  document: async () => {
    const references = createReferences(context.sqlite);
    const status = must(await references.commands.create({ kind: 'STATUS', name: 'Нове' }));
    const type = must(
      await createDocumentTypeCommands(context.sqlite).create({
        name: 'Заявка',
        causesMovement: false,
        requirements: noRequirements,
      }),
    );
    must(
      await createDocumentTypeCommands(context.sqlite).replaceStatusRoute({
        documentTypeId: type.id,
        statusIds: [status.id],
      }),
    );
    must(
      await createDocuments(context.sqlite).commands.create({
        documentTypeId: type.id,
        number: '',
        documentDate: '',
        registerId: null,
        registerEntryNumber: '',
        registeredOn: '',
        note: '',
        statusId: status.id,
        isSigned: false,
      }),
    );
  },
  'imported template': async () => {
    const commands = new TemplateCommands(
      new SqliteTransactionRunner(context.sqlite),
      new SqliteTemplateWriter(),
      new DocxtemplaterTemplateEngine(),
      {
        createId: randomUUID,
        sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
      },
    );
    must(await commands.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) }));
  },
};

describe('user record presence', () => {
  it('a fresh database with only the built-in example template has no user records', async () => {
    expect(await presence()).toEqual({ ok: true, value: false });
  });

  it('the built-in template counts as nothing even after it was renamed', async () => {
    context.sqlite
      .prepare("UPDATE document_templates SET name = 'Перейменований' WHERE id = ?")
      .run('built-in-example-template-v1');
    expect(await presence()).toEqual({ ok: true, value: false });
  });

  it.each(Object.keys(creators))('counts as a user record: %s', async (kind) => {
    await creators[kind]!();
    expect(await presence()).toEqual({ ok: true, value: true });
  });

  it('a storage failure is reported, not thrown', async () => {
    context.sqlite.close();
    expect(await presence()).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
  });
});
