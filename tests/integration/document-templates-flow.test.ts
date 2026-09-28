import { createHash } from 'node:crypto';
import BetterSqlite3 from 'better-sqlite3';
import PizZip from 'pizzip';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageDocumentTemplates } from '../../src/application/use-cases/document-templates/manage-document-templates';
import { GenerateDocument } from '../../src/application/use-cases/document-templates/generate-document';
import { ManageGeneratedDocuments } from '../../src/application/use-cases/document-templates/manage-generated-documents';
import type { TemplateLayout } from '../../src/domain/document-templates';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTemplateRepository } from '../../src/infrastructure/database/sqlite-document-template-repository';
import { SqliteGeneratedDocumentRepository } from '../../src/infrastructure/database/sqlite-generated-document-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { OoxmlDocxTemplateEngine } from '../../src/infrastructure/docx/ooxml-docx-template-engine';
import { buildDocx } from '../support/docx-fixture';

const opened: BetterSqlite3.Database[] = [];
afterEach(() => { for (const sqlite of opened.splice(0)) sqlite.close(); });

describe('document templates application flow', () => {
  it('imports, marks, generates and reads back a docx', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    opened.push(sqlite);
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
    const transaction = new SqliteTransactionRunner(sqlite);
    const templates = new SqliteDocumentTemplateRepository();
    const generated = new SqliteGeneratedDocumentRepository();
    const engine = new OoxmlDocxTemplateEngine();
    const manage = new ManageDocumentTemplates(transaction, templates, engine, {
      createId: () => 'template-1',
      sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
    });
    const generate = new GenerateDocument(transaction, templates, generated, engine);
    const documents = new ManageGeneratedDocuments(transaction, templates, generated);
    const source = buildDocx('<w:p><w:r><w:t>Кому: Олена</w:t></w:r></w:p><w:p><w:r><w:t>Рядок: Приклад</w:t></w:r></w:p>');

    const imported = await manage.import({ fileName: 'Акт.DOCX', bytes: source });
    expect(imported).toEqual({ ok: true, value: { id: 'template-1' } });
    const layout: TemplateLayout = {
      formatVersion: 1,
      fields: [{ key: 'recipient', label: 'Отримувач', kind: 'TEXT', source: { kind: 'MANUAL' } }],
      lists: [{ key: 'lines', label: 'Рядки', columns: [{ key: 'name', label: 'Назва', kind: 'TEXT', source: { kind: 'MANUAL' }, autoNumber: false }] }],
      marks: [
        { at: { paragraph: 0, start: 6, end: 11 }, target: { field: 'recipient' } },
        { at: { paragraph: 1, start: 7, end: 14 }, target: { list: 'lines', column: 'name' } },
      ],
      repeats: [{ kind: 'PARAGRAPHS', list: 'lines', firstParagraph: 1, lastParagraph: 1, removeParagraphs: [] }],
    };
    expect(await manage.saveLayout({ id: 'template-1', layout })).toEqual({ ok: true, value: undefined });
    const created = await generate.generate({ templateId: 'template-1', title: 'Новий акт', documentId: null,
      values: { fields: { recipient: 'Марія' }, lists: { lines: [{ name: 'Стіл' }, { name: 'Лампа' }] } } });
    expect(created).toMatchObject({ ok: true, value: { fileName: 'Новий акт.docx' } });
    if (!created.ok) return;
    const file = await documents.readFile(created.value.id);
    expect(file.ok).toBe(true);
    if (!file.ok) return;
    const xml = new PizZip(file.value.bytes).file('word/document.xml')?.asText();
    expect(xml).toContain('Марія');
    expect(xml).toContain('Стіл');
    expect(xml).toContain('Лампа');
    expect((xml?.match(/Рядок:/g) ?? []).length).toBe(2);
  });
});
