import { describe, expect, it } from 'vitest';
import { emptyLayout, type TemplateLayout } from '../../src/domain/document-templates';
import { err, ok } from '../../src/domain/result';
import type { DocxTemplateEngine } from '../../src/application/ports/docx-template-engine';
import type { DocumentTemplateRepository, GeneratedDocumentRepository, StoredGeneratedDocument, StoredTemplate } from '../../src/application/ports/document-template-repository';
import type { TransactionRunner } from '../../src/application/ports/transaction-runner';
import { ManageDocumentTemplates } from '../../src/application/use-cases/document-templates/manage-document-templates';
import { GenerateDocument } from '../../src/application/use-cases/document-templates/generate-document';
import { ManageGeneratedDocuments } from '../../src/application/use-cases/document-templates/manage-generated-documents';

type Tx = { readonly token: true };
const tx: Tx = { token: true };
const transactions: TransactionRunner<Tx> = { run: async ({ work }) => work(tx) };
const source = new Uint8Array([1, 2]);
const structure = { paragraphs: [{ textLength: 4, location: { kind: 'BODY' as const } }], tables: [] };
const view = { blocks: [], notices: [] };
const identity = { createId: () => 'template-1', sha256: () => 'digest' };

function storedTemplate(layoutJson = JSON.stringify(emptyLayout())): StoredTemplate {
  return { id: 'template-1', name: 'Акт', sourceFileName: 'Акт.docx', sourceBytes: source,
    sourceSha256: 'digest', layoutJson, createdAt: 'now', updatedAt: 'now' };
}

function fixtures() {
  const templates = new Map<string, StoredTemplate>();
  const generated = new Map<string, StoredGeneratedDocument>();
  let inspected = ok(undefined) as ReturnType<DocxTemplateEngine['inspect']>;
  let rendered = ok(new Uint8Array([9, 8])) as ReturnType<DocxTemplateEngine['render']>;
  let documentExists = true;
  function existingTemplate(id: string): StoredTemplate {
    const template = templates.get(id);
    if (!template) throw new Error('Missing fixture template');
    return template;
  }
  function existingGenerated(id: string): StoredGeneratedDocument {
    const document = generated.get(id);
    if (!document) throw new Error('Missing fixture generated document');
    return document;
  }
  const templateRepo: DocumentTemplateRepository<Tx> = {
    insert: ({ template }) => { const stored = { ...template, createdAt: 'now', updatedAt: 'now' }; templates.set(stored.id, stored); return stored; },
    find: ({ id }) => templates.get(id) ?? null,
    list: () => [...templates.values()].map((template) => ({ id: template.id, name: template.name, sourceFileName: template.sourceFileName,
      sourceSha256: template.sourceSha256, createdAt: template.createdAt, updatedAt: template.updatedAt,
      fieldCount: JSON.parse(template.layoutJson).fields.length, listCount: 0, generatedCount: 0 })),
    saveLayout: ({ id, layoutJson }) => { templates.set(id, { ...existingTemplate(id), layoutJson }); },
    rename: ({ id, name }) => { templates.set(id, { ...existingTemplate(id), name }); },
    delete: ({ id }) => { templates.delete(id); },
  };
  const generatedRepo: GeneratedDocumentRepository<Tx> = {
    insert: ({ document }) => { const stored = { ...document, id: `generated-${generated.size + 1}`, createdAt: 'now', updatedAt: 'now' }; generated.set(stored.id, stored); return stored; },
    find: ({ id }) => generated.get(id) ?? null,
    list: () => ({ items: [], total: 0 }),
    rename: ({ id, title }) => { generated.set(id, { ...existingGenerated(id), title }); },
    setDocument: ({ id, documentId }) => { generated.set(id, { ...existingGenerated(id), documentId }); },
    delete: ({ id }) => { generated.delete(id); },
    documentExists: () => documentExists,
  };
  const engine: DocxTemplateEngine = {
    readMarkingView: () => ok({ structure, view }),
    compile: () => ok(new Uint8Array([4])),
    inspect: () => inspected,
    render: () => rendered,
  };
  return {
    templates, generated, engine,
    setInspected: (result: ReturnType<DocxTemplateEngine['inspect']>) => { inspected = result; },
    setRendered: (result: ReturnType<DocxTemplateEngine['render']>) => { rendered = result; },
    setDocumentExists: (value: boolean) => { documentExists = value; },
    manage: new ManageDocumentTemplates(transactions, templateRepo, engine, identity),
    generate: new GenerateDocument(transactions, templateRepo, generatedRepo, engine),
    documents: new ManageGeneratedDocuments(transactions, templateRepo, generatedRepo),
  };
}

describe('document template use cases', () => {
  it('import rejects .doc with the save-as hint', async () => {
    const f = fixtures();
    expect(await f.manage.import({ fileName: 'old.doc', bytes: source })).toMatchObject({ ok: false, error: {
      code: 'TEMPLATE_SOURCE_NOT_DOCX', message: 'Підтримуються лише файли .docx. Збережіть документ у Word як .docx',
    } });
    expect(f.templates.size).toBe(0);
  });

  it('import rejects files over 10 MB', async () => {
    const f = fixtures();
    expect(await f.manage.import({ fileName: 'big.docx', bytes: new Uint8Array(10 * 1024 * 1024 + 1) }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_TOO_LARGE' } });
    expect(f.templates.size).toBe(0);
  });

  it('saveLayout does not store a layout the engine cannot inspect', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.setInspected(err({ code: 'TEMPLATE_COMPILE_FAILED', message: 'Пошкоджений цикл' }));
    const layout = { ...emptyLayout(), fields: [{ key: 'f', label: 'Поле', kind: 'TEXT' as const, source: { kind: 'MANUAL' as const } }] };
    expect(await f.manage.saveLayout({ id: 'template-1', layout })).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
    expect(f.templates.get('template-1')?.layoutJson).toBe(JSON.stringify(emptyLayout()));
  });

  it('saveLayout returns violations with addresses', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const layout: TemplateLayout = { ...emptyLayout(), fields: [{ key: 'f', label: 'Поле', kind: 'TEXT', source: { kind: 'MANUAL' } }],
      marks: [{ at: { paragraph: 0, start: 0, end: 5 }, target: { field: 'f' } }] };
    expect(await f.manage.saveLayout({ id: 'template-1', layout })).toMatchObject({ ok: false, error: {
      code: 'TEMPLATE_LAYOUT_INVALID', violations: [{ rule: 'RANGE_OUTSIDE_PARAGRAPH', field: 'f', paragraph: 0 }],
    } });
  });

  it('generate stores rendered bytes, manual values and a template name snapshot', async () => {
    const f = fixtures();
    const layout: TemplateLayout = { ...emptyLayout(), fields: [{ key: 'f', label: 'Поле', kind: 'TEXT', source: { kind: 'MANUAL' } }] };
    f.templates.set('template-1', storedTemplate(JSON.stringify(layout)));
    const values = { fields: { f: 'Ручне значення' }, lists: {} };
    expect(await f.generate.generate({ templateId: 'template-1', values, title: 'Звіт/один', documentId: null }))
      .toEqual({ ok: true, value: { id: 'generated-1', fileName: 'Звіт_один.docx' } });
    expect(f.generated.get('generated-1')).toMatchObject({ templateName: 'Акт', fileBytes: new Uint8Array([9, 8]), inputValuesJson: JSON.stringify(values) });
  });

  it.each([
    ['CON', '_CON.docx'],
    ['nul', '_nul.docx'],
    ['AUX', '_AUX.docx'],
    ['com1', '_com1.docx'],
    ['LPT9.txt', '_LPT9.txt.docx'],
  ])('generate makes reserved Windows device title %s a safe filename', async (title, fileName) => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    expect(await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title, documentId: null }))
      .toMatchObject({ ok: true, value: { fileName } });
    expect(f.generated.get('generated-1')?.title).toBe(title);
  });

  it('generate removes ASCII controls and trailing dots from the filename', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const title = 'Назва\u0000\u001f\u007f/кінець.';
    expect(await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title, documentId: null }))
      .toMatchObject({ ok: true, value: { fileName: 'Назва____кінець.docx' } });
    expect(f.generated.get('generated-1')?.title).toBe(title);
  });

  it('generate limits a Unicode filename to 255 UTF-8 bytes without changing the title', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const title = 'Ж'.repeat(200);
    const result = await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title, documentId: null });
    expect(result).toMatchObject({ ok: true, value: { fileName: `${'Ж'.repeat(125)}.docx` } });
    expect(f.generated.get('generated-1')?.title).toBe(title);
  });

  it('generate reserves room for a device-name prefix when a Unicode filename reaches the byte limit', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const title = `CON.${'Ж'.repeat(123)}`;
    const result = await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title, documentId: null });
    expect(result).toMatchObject({ ok: true, value: { fileName: `_CON.${'Ж'.repeat(122)}.docx` } });
    if (!result.ok) return;
    expect(new TextEncoder().encode(result.value.fileName).length).toBeLessThanOrEqual(255);
    expect(f.generated.get('generated-1')?.title).toBe(title);
  });

  it('generate rejects a missing document id without storing', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.setDocumentExists(false);
    expect(await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title: 'Звіт', documentId: 'missing' }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT', recordId: 'missing' } });
    expect(f.generated.size).toBe(0);
  });

  it('generate does not store anything when rendering fails', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.setRendered(err({ code: 'TEMPLATE_COMPILE_FAILED', message: 'Помилка шаблону' }));
    expect(await f.generate.generate({ templateId: 'template-1', values: { fields: {}, lists: {} }, title: 'Звіт', documentId: null }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
    expect(f.generated.size).toBe(0);
  });

  it('get returns TEMPLATE_LAYOUT_INVALID for corrupt json', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate('{'));
    expect(await f.manage.get('template-1')).toMatchObject({ ok: false, error: { code: 'TEMPLATE_LAYOUT_INVALID' } });
  });

  it('getValues drops removed fields and names them by key', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate(JSON.stringify({ ...emptyLayout(), fields: [{ key: 'current', label: 'Поточне', kind: 'TEXT', source: { kind: 'MANUAL' } }] })));
    f.generated.set('generated-1', { id: 'generated-1', templateId: 'template-1', templateName: 'Акт', documentId: null,
      title: 'Звіт', fileName: 'Звіт.docx', fileBytes: source, inputValuesJson: JSON.stringify({ fields: { current: 'Так', removed: 'Старе' }, lists: {} }), createdAt: 'now', updatedAt: 'now' });
    expect(await f.documents.getValues('generated-1')).toEqual({ ok: true, value: {
      templateId: 'template-1', values: { fields: { current: 'Так' }, lists: {} }, discardedLabels: ['removed'],
    } });
  });

  it('getValues returns a typed failure for corrupt persisted values', async () => {
    const f = fixtures();
    f.generated.set('generated-1', { id: 'generated-1', templateId: null, templateName: 'Акт', documentId: null,
      title: 'Звіт', fileName: 'Звіт.docx', fileBytes: source, inputValuesJson: '{', createdAt: 'now', updatedAt: 'now' });
    expect(await f.documents.getValues('generated-1')).toMatchObject({ ok: false, error: { code: 'GENERATION_VALUES_INVALID' } });
  });
});
