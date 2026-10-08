import { describe, expect, it } from 'vitest';
import { err, ok } from '../../src/domain/result';
import type { TemplateTag } from '../../src/domain/document-templates';
import type { DocxTemplateEngine } from '../../src/application/ports/docx-template-engine';
import type {
  DocumentTemplateRepository,
  GeneratedDocumentRepository,
  StoredGeneratedDocument,
  StoredTemplate,
} from '../../src/application/ports/document-template-repository';
import type { TransactionRunner } from '../../src/application/ports/transaction-runner';
import { ManageDocumentTemplates } from '../../src/application/use-cases/document-templates/manage-document-templates';
import { GenerateDocument } from '../../src/application/use-cases/document-templates/generate-document';
import { ManageGeneratedDocuments } from '../../src/application/use-cases/document-templates/manage-generated-documents';

type Tx = { readonly token: true };
const tx: Tx = { token: true };
const transactions: TransactionRunner<Tx> = { run: async ({ work }) => work(tx) };
const source = new Uint8Array([1, 2]);
const identity = { createId: () => 'template-1', sha256: () => 'digest' };
const field: TemplateTag = { kind: 'FIELD', name: 'ПІБ', raw: 'ПІБ', children: [] };
const list: TemplateTag = {
  kind: 'LIST',
  name: 'Позиції',
  raw: '#Позиції',
  children: [{ kind: 'FIELD', name: 'Назва', raw: 'Назва', children: [] }],
};

function storedTemplate(): StoredTemplate {
  return {
    id: 'template-1',
    name: 'Акт',
    sourceFileName: 'Акт.docx',
    sourceBytes: source,
    sourceSha256: 'digest',
    createdAt: 'now',
    updatedAt: 'now',
  };
}

function fixtures() {
  const templates = new Map<string, StoredTemplate>();
  const generated = new Map<string, StoredGeneratedDocument>();
  let tags = ok([field, list] as readonly TemplateTag[]) as ReturnType<
    DocxTemplateEngine['readTags']
  >;
  let rendered = ok(new Uint8Array([9, 8])) as ReturnType<DocxTemplateEngine['render']>;
  let renderData: Record<string, unknown> | null = null;
  let documentExists = true;
  const templateRepo: DocumentTemplateRepository<Tx> = {
    insert: ({ template }) => {
      const stored = { ...template, createdAt: 'now', updatedAt: 'now' };
      templates.set(stored.id, stored);
      return stored;
    },
    find: ({ id }) => templates.get(id) ?? null,
    findSummary: ({ id }) => {
      const template = templates.get(id);
      return template
        ? {
            id: template.id,
            name: template.name,
            sourceFileName: template.sourceFileName,
            sourceSha256: template.sourceSha256,
            createdAt: template.createdAt,
            updatedAt: template.updatedAt,
            generatedCount: 0,
          }
        : null;
    },
    list: () =>
      [...templates.values()].map((template) => ({
        id: template.id,
        name: template.name,
        sourceFileName: template.sourceFileName,
        sourceSha256: template.sourceSha256,
        sourceBytes: template.sourceBytes,
        createdAt: template.createdAt,
        updatedAt: template.updatedAt,
        generatedCount: 0,
      })),
    rename: ({ id, name }) => {
      const template = templates.get(id);
      if (template) templates.set(id, { ...template, name });
    },
    delete: ({ id }) => {
      templates.delete(id);
      for (const [key, document] of generated)
        if (document.templateId === id) generated.set(key, { ...document, templateId: null });
    },
    listFieldKinds: () => [],
    saveFieldKind: () => undefined,
    personAttributeExists: () => false,
    listFieldCases: () => [],
    saveFieldCase: () => undefined,
    listRoles: () => [],
    insertRole: ({ list, name }) => ({ id: 'role-1', list, name }),
    renameRole: () => undefined,
    deleteRole: () => undefined,
    listFieldRoles: () => [],
    saveFieldRole: () => undefined,
  };
  const generatedRepo: GeneratedDocumentRepository<Tx> = {
    insert: ({ document }) => {
      const stored = {
        ...document,
        id: `generated-${generated.size + 1}`,
        createdAt: 'now',
        updatedAt: 'now',
      };
      generated.set(stored.id, stored);
      return stored;
    },
    find: ({ id }) => generated.get(id) ?? null,
    list: () => ({ items: [], total: 0 }),
    rename: ({ id, title }) => {
      const document = generated.get(id);
      if (document) generated.set(id, { ...document, title });
    },
    setDocument: ({ id, documentId }) => {
      const document = generated.get(id);
      if (document) generated.set(id, { ...document, documentId });
    },
    delete: ({ id }) => {
      generated.delete(id);
    },
    documentExists: () => documentExists,
  };
  const engine: DocxTemplateEngine = {
    readTags: () => tags,
    render: (_bytes, data) => {
      renderData = data;
      return rendered;
    },
  };
  return {
    templates,
    generated,
    getRenderData: () => renderData,
    setTags: (result: ReturnType<DocxTemplateEngine['readTags']>) => {
      tags = result;
    },
    setRendered: (result: ReturnType<DocxTemplateEngine['render']>) => {
      rendered = result;
    },
    setDocumentExists: (value: boolean) => {
      documentExists = value;
    },
    manage: new ManageDocumentTemplates(transactions, templateRepo, engine, identity),
    generate: new GenerateDocument(transactions, templateRepo, generatedRepo, engine),
    documents: new ManageGeneratedDocuments(transactions, templateRepo, generatedRepo, engine),
  };
}

describe('document template use cases', () => {
  it('import rejects .doc with the save-as hint', async () => {
    const f = fixtures();
    expect(await f.manage.import({ fileName: 'old.doc', bytes: source })).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_SOURCE_NOT_DOCX' },
    });
    expect(f.templates.size).toBe(0);
  });

  it('import rejects files over 10 MB', async () => {
    const f = fixtures();
    expect(
      await f.manage.import({ fileName: 'big.docx', bytes: new Uint8Array(10 * 1024 * 1024 + 1) }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_TOO_LARGE' } });
    expect(f.templates.size).toBe(0);
  });

  it('import rejects a document with invalid markup and stores nothing', async () => {
    const f = fixtures();
    f.setTags(
      err({
        code: 'TEMPLATE_MARKUP_INVALID',
        message: 'Помилка',
        issues: [{ tag: 'ПІБ', problem: 'SYNTAX', explanation: 'Мітку не закрито' }],
      }),
    );
    expect(await f.manage.import({ fileName: 'Акт.docx', bytes: source })).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_MARKUP_INVALID', issues: [{ problem: 'SYNTAX' }] },
    });
    expect(f.templates.size).toBe(0);
  });

  it('import rejects a document without tags', async () => {
    const f = fixtures();
    f.setTags(ok([]));
    expect(await f.manage.import({ fileName: 'Акт.docx', bytes: source })).toMatchObject({
      ok: false,
      error: { issues: [{ problem: 'NO_TAGS' }] },
    });
    expect(f.templates.size).toBe(0);
  });

  it('get returns the form built from the stored file', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    expect(await f.manage.get('template-1')).toMatchObject({
      ok: true,
      value: { form: { fields: ['ПІБ'], lists: [{ name: 'Позиції', columns: ['Назва'] }] } },
    });
  });

  it('list returns field and list names for each template', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    expect(await f.manage.list()).toMatchObject({
      ok: true,
      value: [{ fieldNames: ['ПІБ', 'Позиції'] }],
    });
  });

  it('generate renders values into the stored template', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const values = { fields: { ПІБ: 'Марія' }, lists: { Позиції: [{ Назва: 'Стіл' }] } };
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values,
        title: 'Звіт/один',
        documentId: null,
      }),
    ).toEqual({ ok: true, value: { id: 'generated-1', fileName: 'Звіт_один.docx' } });
    expect(f.getRenderData()).toEqual({ ПІБ: 'Марія', Позиції: [{ Назва: 'Стіл' }] });
    expect(f.generated.get('generated-1')).toMatchObject({
      templateName: 'Акт',
      fileBytes: new Uint8Array([9, 8]),
      inputValuesJson: JSON.stringify(values),
    });
  });

  it('generate rejects values for tags the template does not have', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values: { fields: { Видалене: 'x' }, lists: {} },
        title: 'Звіт',
        documentId: null,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'GENERATION_VALUES_INVALID', keys: ['Видалене'] },
    });
    expect(f.generated.size).toBe(0);
  });

  it('getValues fails with TEMPLATE_NOT_FOUND after the template is deleted', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const created = await f.generate.generate({
      templateId: 'template-1',
      values: { fields: {}, lists: {} },
      title: 'Звіт',
      documentId: null,
    });
    expect(created.ok).toBe(true);
    expect(await f.manage.delete('template-1')).toMatchObject({ ok: true });
    expect(await f.documents.getValues('generated-1')).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_NOT_FOUND' },
    });
  });

  it('getValues discards names absent from the current file', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.generated.set('generated-1', {
      id: 'generated-1',
      templateId: 'template-1',
      templateName: 'Акт',
      documentId: null,
      title: 'Звіт',
      fileName: 'Звіт.docx',
      fileBytes: source,
      inputValuesJson: JSON.stringify({ fields: { ПІБ: 'Так', Видалене: 'Старе' }, lists: {} }),
      createdAt: 'now',
      updatedAt: 'now',
    });
    expect(await f.documents.getValues('generated-1')).toMatchObject({
      ok: true,
      value: { values: { fields: { ПІБ: 'Так' } }, discardedLabels: ['Видалене'] },
    });
  });

  it.each([
    '{',
    '[]',
    '{"fields":{},"lists":{"Позиції":"bad"}}',
    '{"fields":{"ПІБ":7},"lists":{}}',
    '{"fields":{},"lists":{"Позиції":[{"Назва":7}]}}',
  ])('rejects corrupt saved values: %s', async (inputValuesJson) => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.generated.set('generated-1', {
      id: 'generated-1',
      templateId: 'template-1',
      templateName: 'Акт',
      documentId: null,
      title: 'Звіт',
      fileName: 'Звіт.docx',
      fileBytes: source,
      inputValuesJson,
      createdAt: 'now',
      updatedAt: 'now',
    });
    expect(await f.documents.getValues('generated-1')).toMatchObject({
      ok: false,
      error: { code: 'GENERATION_VALUES_INVALID' },
    });
  });

  it('generate does not store anything when rendering fails', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.setRendered(err({ code: 'TEMPLATE_RENDER_FAILED', message: 'Помилка шаблону' }));
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values: { fields: {}, lists: {} },
        title: 'Звіт',
        documentId: null,
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_RENDER_FAILED' } });
    expect(f.generated.size).toBe(0);
  });

  it('generate rejects a missing document id without storing', async () => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    f.setDocumentExists(false);
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values: { fields: {}, lists: {} },
        title: 'Звіт',
        documentId: 'missing',
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordId: 'missing' },
    });
    expect(f.generated.size).toBe(0);
  });

  it.each([
    ['CON', '_CON.docx'],
    ['nul', '_nul.docx'],
    ['LPT9.txt', '_LPT9.txt.docx'],
  ])('uses a safe filename for reserved device name %s', async (title, fileName) => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values: { fields: {}, lists: {} },
        title,
        documentId: null,
      }),
    ).toMatchObject({ ok: true, value: { fileName } });
  });

  it.each([
    ['звіт. ', 'звіт.docx'],
    ['A\u0001B\ud800', 'A_B_.docx'],
    ['CON.' + 'ї'.repeat(123), '_CON.' + 'ї'.repeat(122) + '.docx'],
  ])('sanitizes filename edge case %s', async (title, expected) => {
    const f = fixtures();
    f.templates.set('template-1', storedTemplate());
    const result = await f.generate.generate({
      templateId: 'template-1',
      values: { fields: {}, lists: {} },
      title,
      documentId: null,
    });
    expect(result).toMatchObject({ ok: true, value: { fileName: expected } });
  });
});
