import { createHash } from 'node:crypto';
import BetterSqlite3 from 'better-sqlite3';
import PizZip from 'pizzip';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageDocumentTemplates } from '../../src/application/use-cases/document-templates/manage-document-templates';
import { GenerateDocument } from '../../src/application/use-cases/document-templates/generate-document';
import { ManageGeneratedDocuments } from '../../src/application/use-cases/document-templates/manage-generated-documents';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTemplateRepository } from '../../src/infrastructure/database/sqlite-document-template-repository';
import { SqliteGeneratedDocumentRepository } from '../../src/infrastructure/database/sqlite-generated-document-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import { buildDocx, paragraph } from '../support/docx-fixture';

const opened: BetterSqlite3.Database[] = [];
afterEach(() => { for (const sqlite of opened.splice(0)) sqlite.close(); });

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  opened.push(sqlite);
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  const transaction = new SqliteTransactionRunner(sqlite);
  const templates = new SqliteDocumentTemplateRepository();
  const generated = new SqliteGeneratedDocumentRepository();
  const engine = new DocxtemplaterTemplateEngine();
  const manage = new ManageDocumentTemplates(transaction, templates, engine, {
    createId: () => 'template-1', sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  });
  return { sqlite, manage, generate: new GenerateDocument(transaction, templates, generated, engine),
    documents: new ManageGeneratedDocuments(transaction, templates, generated, engine) };
}

describe('document templates application flow', () => {
  it('imports, generates and reads back a tagged docx', async () => {
    const f = flow();
    const source = buildDocx(paragraph('Кому: {ПІБ}') + paragraph('{#Рядки}') + paragraph('Рядок: {Назва}') + paragraph('{/Рядки}'));
    expect(await f.manage.import({ fileName: 'Акт.DOCX', bytes: source })).toEqual({ ok: true, value: { id: 'template-1' } });
    expect(await f.manage.get('template-1')).toMatchObject({ ok: true, value: { form: { fields: ['ПІБ'], lists: [{ name: 'Рядки', columns: ['Назва'] }] } } });
    const created = await f.generate.generate({ templateId: 'template-1', title: 'Новий акт', documentId: null,
      values: { fields: { ПІБ: 'Марія' }, lists: { Рядки: [{ Назва: 'Стіл' }, { Назва: 'Лампа' }] } } });
    expect(created).toMatchObject({ ok: true, value: { fileName: 'Новий акт.docx' } });
    if (!created.ok) return;
    const file = await f.documents.readFile(created.value.id);
    expect(file.ok).toBe(true);
    if (!file.ok) return;
    const xml = new PizZip(file.value.bytes).file('word/document.xml')?.asText();
    expect(xml).toContain('Марія');
    expect(xml).toContain('Стіл');
    expect(xml).toContain('Лампа');
    expect((xml?.match(/Рядок:/g) ?? []).length).toBe(2);
  });

  it('does not store a document with invalid markup', async () => {
    const f = flow();
    expect(await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ')) }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_MARKUP_INVALID', issues: [{ problem: 'SYNTAX' }] } });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_templates').get()).toEqual({ count: 0 });
  });

  it('sets, reads and resets a field kind', async () => {
    const f = flow();
    const source = buildDocx(paragraph('Кому: {ПІБ}') + paragraph('{#Рядки}') + paragraph('{Назва}') + paragraph('{/Рядки}'));
    await f.manage.import({ fileName: 'Акт.docx', bytes: source });
    const before = await f.manage.get('template-1');
    if (!before.ok) throw new Error('template missing');

    expect(await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' })).toEqual({ ok: true, value: undefined });
    expect(await f.manage.setFieldKind({ templateId: 'template-1', list: 'Рядки', name: 'Назва', kind: 'INVENTORY_NAME' })).toEqual({ ok: true, value: undefined });
    const both = await f.manage.get('template-1');
    expect(both).toMatchObject({ ok: true, value: { fieldKinds: [
      { list: null, name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' },
      { list: 'Рядки', name: 'Назва', kind: 'INVENTORY_NAME' },
    ] } });

    await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'ПІБ', kind: 'TEXT' });
    const reset = await f.manage.get('template-1');
    expect(reset).toMatchObject({ ok: true, value: { fieldKinds: [{ list: 'Рядки', name: 'Назва', kind: 'INVENTORY_NAME' }] } });
    if (reset.ok) expect(reset.value.template.updatedAt).toBe(before.value.template.updatedAt);
  });

  it('sets and reads a field case', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });
    await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' });

    expect(await f.manage.setFieldCase({ templateId: 'template-1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' })).toEqual({ ok: true, value: undefined });
    expect(await f.manage.get('template-1')).toMatchObject({ ok: true, value: { fieldCases: [{ list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' }] } });

    await f.manage.setFieldCase({ templateId: 'template-1', list: null, name: 'ПІБ', grammaticalCase: 'NOMINATIVE' });
    expect(await f.manage.get('template-1')).toMatchObject({ ok: true, value: { fieldCases: [] } });
  });

  it('rejects a case for a text field', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });

    expect(await f.manage.setFieldCase({ templateId: 'template-1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE', message: 'Для цього типу поля відмінок не задається' } });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_cases').get()).toEqual({ count: 0 });
  });

  it('changing the kind to DATE resets the case', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });
    await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' });
    await f.manage.setFieldCase({ templateId: 'template-1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' });

    await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'ПІБ', kind: 'DATE' });
    expect(await f.manage.get('template-1')).toMatchObject({ ok: true, value: { fieldCases: [] } });
  });

  it('rejects a case for a missing template or mark', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });

    expect(await f.manage.setFieldCase({ templateId: 'missing', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    expect(await f.manage.setFieldCase({ templateId: 'template-1', list: 'Рядки', name: 'ПІБ', grammaticalCase: 'DATIVE' }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_FIELD_NOT_FOUND' } });
  });

  it('rejects a kind for a missing template or mark', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}') + paragraph('{#Рядки}') + paragraph('{Назва}') + paragraph('{/Рядки}')) });

    expect(await f.manage.setFieldKind({ templateId: 'missing', list: null, name: 'ПІБ', kind: 'DATE' }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    expect(await f.manage.setFieldKind({ templateId: 'template-1', list: null, name: 'Назва', kind: 'DATE' }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_FIELD_NOT_FOUND', message: 'Такого поля немає в шаблоні' } });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_kinds').get()).toEqual({ count: 0 });
  });
});
