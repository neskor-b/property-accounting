import { DocumentTemplateQueries } from '../../src/application/document-templates/document-template-queries';
import { SqliteDocumentTemplateReader } from '../../src/infrastructure/database/document-templates/sqlite-document-template-reader';
import { createHash } from 'node:crypto';
import BetterSqlite3 from 'better-sqlite3';
import PizZip from 'pizzip';
import { afterEach, describe, expect, it } from 'vitest';
import { TemplateCommands } from '../../src/application/document-templates/template-commands';
import { TemplateServiceQueries } from '../../src/application/document-templates/template-service-queries';
import { TemplateRoleCommands } from '../../src/application/document-templates/template-role-commands';
import { GenerateDocument } from '../../src/application/document-templates/generate-document';
import { GeneratedDocumentCommands } from '../../src/application/document-templates/generated-document-commands';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteTemplateWriter } from '../../src/infrastructure/database/document-templates/sqlite-template-writer';
import { SqliteTemplateAutofillWriter } from '../../src/infrastructure/database/document-templates/sqlite-template-autofill-writer';
import { SqliteGeneratedDocumentWriter } from '../../src/infrastructure/database/document-templates/sqlite-generated-document-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import { buildDocx, paragraph } from '../support/docx-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const opened: BetterSqlite3.Database[] = [];
afterEach(() => {
  for (const sqlite of opened.splice(0)) sqlite.close();
});

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  opened.push(sqlite);
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  const transaction = new SqliteTransactionRunner(sqlite);
  const templates = new SqliteTemplateWriter();
  const generated = new SqliteGeneratedDocumentWriter();
  const engine = new DocxtemplaterTemplateEngine();
  let templateSequence = 0;
  const manage = new TemplateCommands(transaction, templates, engine, {
    createId: () => `template-${(templateSequence += 1)}`,
    sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  });
  return {
    sqlite,
    manage,
    queries: new DocumentTemplateQueries(new SqliteDocumentTemplateReader(sqlite), engine),
    roles: new TemplateRoleCommands(transaction, templates, engine),
    generate: new GenerateDocument(
      transaction,
      templates,
      generated,
      new SqliteTemplateAutofillWriter(),
      engine,
    ),
    documents: new GeneratedDocumentCommands(transaction, generated),
  };
}

function attribute(f: ReturnType<typeof flow>, name: string): Promise<string> {
  f.sqlite
    .prepare(
      'INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
    )
    .run(`attribute-${name}`, name, name.toLocaleLowerCase('uk-UA'), 'now', 'now');
  return Promise.resolve(`attribute-${name}`);
}

async function rolesOf(f: ReturnType<typeof flow>) {
  const details = await f.queries.getTemplate('template-1');
  if (!details.ok) throw new Error('template missing');
  return details.value.roles;
}

describe('document templates application flow', () => {
  it('persists computations, previews current inputs and recalculates untrusted results in DOCX', async () => {
    const f = flow();
    await f.manage.import({
      fileName: 'Розрахунок.docx',
      bytes: buildDocx(
        paragraph('Разом: {Разом}') +
          paragraph('{#Майно}') +
          paragraph('{Кількість} × {Ціна} = {Вартість}') +
          paragraph('{/Майно}'),
      ),
    });
    const base = {
      templateId: 'template-1',
      kind: 'COMPUTED' as const,
      attributeId: null,
      role: null,
    };
    expect(
      await f.manage.setFieldKind({
        ...base,
        list: 'Майно',
        name: 'Вартість',
        computation: {
          operation: 'PRODUCT',
          list: 'Майно',
          left: 'Кількість',
          right: 'Ціна',
          format: 'MONEY',
        },
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(
      await f.manage.setFieldKind({
        ...base,
        list: null,
        name: 'Разом',
        computation: {
          operation: 'SUM_PRODUCT',
          list: 'Майно',
          left: 'Кількість',
          right: 'Ціна',
          format: 'MONEY',
        },
      }),
    ).toEqual({ ok: true, value: undefined });
    const values = {
      fields: { Разом: '99999' },
      lists: { Майно: [{ Кількість: '2', Ціна: '125,50', Вартість: '99999' }] },
    };
    expect(await f.queries.previewComputations({ templateId: 'template-1', values })).toMatchObject(
      {
        ok: true,
        value: {
          values: { fields: { Разом: '251,00' }, lists: { Майно: [{ Вартість: '251,00' }] } },
          issues: [],
        },
      },
    );
    const result = await f.generate.generate({
      templateId: 'template-1',
      values,
      title: 'Акт',
      documentId: null,
      source: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    const file = await f.queries.readFile(result.value.id);
    if (!file.ok) throw new Error(file.error.message);
    const xml = new PizZip(file.value.bytes).file('word/document.xml')?.asText();
    expect(xml).toContain('251,00');
    expect(xml).not.toContain('99999');
    expect(await f.queries.getValues(result.value.id)).toMatchObject({
      ok: true,
      value: { values: { fields: { Разом: '251,00' } } },
    });
    expect(
      await f.manage.setFieldKind({
        ...base,
        list: 'Майно',
        name: 'Кількість',
        computation: {
          operation: 'PRODUCT',
          list: 'Майно',
          left: 'Ціна',
          right: 'Ціна',
          format: 'NUMBER',
        },
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPUTATION_INVALID' } });
    expect(
      await f.manage.setFieldKind({ ...base, list: 'Майно', name: 'Ціна', kind: 'DATE' }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPUTATION_INVALID' } });
    expect(
      await f.generate.generate({
        templateId: 'template-1',
        values: { ...values, lists: { Майно: [{ Кількість: 'abc', Ціна: '1' }] } },
        title: 'Невірний',
        documentId: null,
        source: null,
      }),
    ).toMatchObject({ ok: false, error: { code: 'GENERATION_VALUES_INVALID' } });
    expect(
      (
        f.sqlite.prepare('SELECT COUNT(*) AS count FROM generated_documents').get() as {
          count: number;
        }
      ).count,
    ).toBe(1);
  });
  it('imports, generates and reads back a tagged docx', async () => {
    const f = flow();
    const source = buildDocx(
      paragraph('Кому: {ПІБ}') +
        paragraph('{#Рядки}') +
        paragraph('Рядок: {Назва}') +
        paragraph('{/Рядки}'),
    );
    expect(await f.manage.import({ fileName: 'Акт.DOCX', bytes: source })).toEqual({
      ok: true,
      value: { id: 'template-1' },
    });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { form: { fields: ['ПІБ'], lists: [{ name: 'Рядки', columns: ['Назва'] }] } },
    });
    const created = await f.generate.generate({
      templateId: 'template-1',
      title: 'Новий акт',
      documentId: null,
      source: null,
      values: {
        fields: { ПІБ: 'Марія' },
        lists: { Рядки: [{ Назва: 'Стіл' }, { Назва: 'Лампа' }] },
      },
    });
    expect(created).toMatchObject({ ok: true, value: { fileName: 'Новий акт.docx' } });
    if (!created.ok) return;
    const file = await f.queries.readFile(created.value.id);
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
    const countBefore = f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_templates').get();
    expect(
      await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ')) }),
    ).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_MARKUP_INVALID', issues: [{ problem: 'SYNTAX' }] },
    });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_templates').get()).toEqual(
      countBefore,
    );
  });

  it('sets, reads and resets a field kind', async () => {
    const f = flow();
    const source = buildDocx(
      paragraph('Кому: {ПІБ}') +
        paragraph('{#Рядки}') +
        paragraph('{Назва}') +
        paragraph('{/Рядки}'),
    );
    await f.manage.import({ fileName: 'Акт.docx', bytes: source });
    const before = await f.queries.getTemplate('template-1');
    if (!before.ok) throw new Error('template missing');

    expect(
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        kind: 'RESPONSIBLE_PERSON',
        attributeId: null,
        role: { newRoleName: 'ПІБ' },
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: 'Рядки',
        name: 'Назва',
        kind: 'INVENTORY_NAME',
        attributeId: null,
        role: null,
      }),
    ).toEqual({ ok: true, value: undefined });
    const both = await f.queries.getTemplate('template-1');
    expect(both).toMatchObject({
      ok: true,
      value: {
        fieldKinds: [
          { list: null, name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' },
          { list: 'Рядки', name: 'Назва', kind: 'INVENTORY_NAME' },
        ],
      },
    });

    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      kind: 'TEXT',
      attributeId: null,
      role: null,
    });
    const reset = await f.queries.getTemplate('template-1');
    expect(reset).toMatchObject({
      ok: true,
      value: { fieldKinds: [{ list: 'Рядки', name: 'Назва', kind: 'INVENTORY_NAME' }] },
    });
    if (reset.ok) expect(reset.value.template.updatedAt).toBe(before.value.template.updatedAt);
  });

  it('sets and reads a field case', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      kind: 'RESPONSIBLE_PERSON',
      attributeId: null,
      role: { newRoleName: 'ПІБ' },
    });

    expect(
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        grammaticalCase: 'DATIVE',
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldCases: [{ list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' }] },
    });

    await f.manage.setFieldCase({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      grammaticalCase: 'NOMINATIVE',
    });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldCases: [] },
    });
  });

  it('rejects a case for a text field', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });

    expect(
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        grammaticalCase: 'DATIVE',
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE',
        message: 'Для цього типу поля відмінок не задається',
      },
    });
    expect(
      f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_cases').get(),
    ).toEqual({ count: 0 });
  });

  it('changing the kind to DATE resets the case', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      kind: 'RESPONSIBLE_PERSON',
      attributeId: null,
      role: { newRoleName: 'ПІБ' },
    });
    await f.manage.setFieldCase({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      grammaticalCase: 'DATIVE',
    });

    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'ПІБ',
      kind: 'DATE',
      attributeId: null,
      role: null,
    });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldCases: [] },
    });
  });

  it('attribute field and regular kind are mutually exclusive', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{Звання_кому}')) });
    const rank = await attribute(f, 'Звання');
    const kinds = () =>
      f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_kinds').get();
    const bound = () =>
      f.sqlite
        .prepare('SELECT COUNT(*) AS count FROM document_template_person_attribute_fields')
        .get();

    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'DATE',
      attributeId: null,
      role: null,
    });
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'PERSON_ATTRIBUTE',
      attributeId: rank,
      role: { newRoleName: 'Звання_кому' },
    });
    expect(kinds()).toEqual({ count: 0 });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldKinds: [{ kind: 'PERSON_ATTRIBUTE', attributeId: rank }] },
    });

    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'DATE',
      attributeId: null,
      role: null,
    });
    expect(bound()).toEqual({ count: 0 });
    expect(kinds()).toEqual({ count: 1 });
  });

  it('PERSON_ATTRIBUTE keeps its case', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{Звання_кому}')) });
    const rank = await attribute(f, 'Звання');
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'PERSON_ATTRIBUTE',
      attributeId: rank,
      role: { newRoleName: 'Звання_кому' },
    });

    expect(
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'Звання_кому',
        grammaticalCase: 'DATIVE',
      }),
    ).toEqual({ ok: true, value: undefined });
    const role = (await rolesOf(f))[0];
    if (!role) throw new Error('role missing');
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'PERSON_ATTRIBUTE',
      attributeId: rank,
      role: { roleId: role.id },
    });
    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldCases: [{ grammaticalCase: 'DATIVE' }] },
    });
  });

  it('unknown attribute → PERSON_ATTRIBUTE_NOT_FOUND, nothing written', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{Звання_кому}')) });

    expect(
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'Звання_кому',
        kind: 'PERSON_ATTRIBUTE',
        attributeId: 'missing',
        role: { newRoleName: 'Звання_кому' },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND', message: 'Реквізит не знайдено' },
    });
    expect(
      f.sqlite
        .prepare('SELECT COUNT(*) AS count FROM document_template_person_attribute_fields')
        .get(),
    ).toEqual({ count: 0 });
  });

  it('deactivated attribute stays bound', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{Звання_кому}')) });
    const rank = await attribute(f, 'Звання');
    await f.manage.setFieldKind({
      templateId: 'template-1',
      list: null,
      name: 'Звання_кому',
      kind: 'PERSON_ATTRIBUTE',
      attributeId: rank,
      role: { newRoleName: 'Звання_кому' },
    });
    f.sqlite.prepare('UPDATE responsible_person_attributes SET is_active = 0').run();

    expect(await f.queries.getTemplate('template-1')).toMatchObject({
      ok: true,
      value: { fieldKinds: [{ kind: 'PERSON_ATTRIBUTE', attributeId: rank }] },
    });
  });

  it('rejects a case for a missing template or mark', async () => {
    const f = flow();
    await f.manage.import({ fileName: 'Акт.docx', bytes: buildDocx(paragraph('{ПІБ}')) });

    expect(
      await f.manage.setFieldCase({
        templateId: 'missing',
        list: null,
        name: 'ПІБ',
        grammaticalCase: 'DATIVE',
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    expect(
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: 'Рядки',
        name: 'ПІБ',
        grammaticalCase: 'DATIVE',
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_FIELD_NOT_FOUND' } });
  });

  it('rejects a kind for a missing template or mark', async () => {
    const f = flow();
    await f.manage.import({
      fileName: 'Акт.docx',
      bytes: buildDocx(
        paragraph('{ПІБ}') + paragraph('{#Рядки}') + paragraph('{Назва}') + paragraph('{/Рядки}'),
      ),
    });

    expect(
      await f.manage.setFieldKind({
        templateId: 'missing',
        list: null,
        name: 'ПІБ',
        kind: 'DATE',
        attributeId: null,
        role: null,
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    expect(
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'Назва',
        kind: 'DATE',
        attributeId: null,
        role: null,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_FIELD_NOT_FOUND', message: 'Такого поля немає в шаблоні' },
    });
    expect(
      f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_kinds').get(),
    ).toEqual({ count: 0 });
  });

  describe('roles', () => {
    const listed = () =>
      buildDocx(
        paragraph('{ПІБ}') +
          paragraph('{Звання}') +
          paragraph('{ПІБ_2}') +
          paragraph('{Дата}') +
          paragraph('{#Позиції}') +
          paragraph('{Назва}') +
          paragraph('{Особа}') +
          paragraph('{/Позиції}'),
      );

    async function prepared() {
      const f = flow();
      await f.manage.import({ fileName: 'Акт.docx', bytes: listed() });
      return f;
    }

    it('creates a person role and binds two fields to it', async () => {
      const f = await prepared();
      const rank = await attribute(f, 'Звання');
      const created = await f.roles.create({
        templateId: 'template-1',
        list: null,
        name: ' Здав ',
      });
      if (!created.ok) throw new Error('role not created');

      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        kind: 'RESPONSIBLE_PERSON',
        attributeId: null,
        role: { roleId: created.value.id },
      });
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'Звання',
        kind: 'PERSON_ATTRIBUTE',
        attributeId: rank,
        role: { roleId: created.value.id },
      });

      expect(await f.queries.getTemplate('template-1')).toMatchObject({
        ok: true,
        value: {
          roles: [{ id: created.value.id, list: null, name: 'Здав' }],
          fieldRoles: [
            { list: null, name: 'Звання', roleId: created.value.id },
            { list: null, name: 'ПІБ', roleId: created.value.id },
          ],
        },
      });
    });

    it('creates a role from newRoleName in the scope of the field', async () => {
      const f = await prepared();

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: 'Позиції',
          name: 'Особа',
          kind: 'RESPONSIBLE_PERSON',
          attributeId: null,
          role: { newRoleName: 'Особа рядка' },
        }),
      ).toEqual({ ok: true, value: undefined });

      expect(await rolesOf(f)).toMatchObject([{ list: 'Позиції', name: 'Особа рядка' }]);
    });

    it('requires a role for person kinds', async () => {
      const f = await prepared();

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: null,
          name: 'ПІБ',
          kind: 'RESPONSIBLE_PERSON',
          attributeId: null,
          role: null,
        }),
      ).toMatchObject({
        ok: false,
        error: {
          code: 'TEMPLATE_FIELD_ROLE_REQUIRED',
          message: 'Для цього типу поля потрібна роль',
        },
      });
      expect(
        f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_kinds').get(),
      ).toEqual({ count: 0 });
    });

    it('rejects a role for an inventory field and writes nothing', async () => {
      const f = await prepared();
      const person = await f.roles.create({
        templateId: 'template-1',
        list: 'Позиції',
        name: 'Особа',
      });
      if (!person.ok) throw new Error('role not created');

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: 'Позиції',
          name: 'Назва',
          kind: 'INVENTORY_NAME',
          attributeId: null,
          role: { roleId: person.value.id },
        }),
      ).toMatchObject({
        ok: false,
        error: { code: 'TEMPLATE_ROLE_KIND_MISMATCH', message: 'Роль не підходить до типу поля' },
      });
      expect(
        f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_kinds').get(),
      ).toEqual({ count: 0 });
      expect(
        f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_roles').get(),
      ).toEqual({ count: 0 });
    });

    it('binds no role to an inventory field', async () => {
      const f = await prepared();

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: 'Позиції',
          name: 'Назва',
          kind: 'INVENTORY_NAME',
          attributeId: null,
          role: null,
        }),
      ).toEqual({ ok: true, value: undefined });
      expect(await rolesOf(f)).toEqual([]);
      expect(
        f.sqlite.prepare('SELECT COUNT(*) AS count FROM document_template_field_roles').get(),
      ).toEqual({ count: 0 });
    });

    it('rejects a role of another scope', async () => {
      const f = await prepared();
      const inList = await f.roles.create({
        templateId: 'template-1',
        list: 'Позиції',
        name: 'Особа',
      });
      if (!inList.ok) throw new Error('role not created');

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: null,
          name: 'ПІБ',
          kind: 'RESPONSIBLE_PERSON',
          attributeId: null,
          role: { roleId: inList.value.id },
        }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_SCOPE_MISMATCH' } });
    });

    it('rejects an unknown role', async () => {
      const f = await prepared();

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: null,
          name: 'ПІБ',
          kind: 'RESPONSIBLE_PERSON',
          attributeId: null,
          role: { roleId: 'missing' },
        }),
      ).toMatchObject({
        ok: false,
        error: { code: 'TEMPLATE_ROLE_NOT_FOUND', message: 'Роль не знайдено' },
      });
    });

    it('rejects a taken newRoleName', async () => {
      const f = await prepared();
      await f.roles.create({ templateId: 'template-1', list: null, name: 'Здав' });

      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: null,
          name: 'ПІБ',
          kind: 'RESPONSIBLE_PERSON',
          attributeId: null,
          role: { newRoleName: 'ЗДАВ' },
        }),
      ).toMatchObject({
        ok: false,
        error: { code: 'TEMPLATE_ROLE_NAME_TAKEN', message: 'Роль з такою назвою вже є' },
      });
      expect(await rolesOf(f)).toHaveLength(1);
    });

    it('changing a person field to DATE drops its role', async () => {
      const f = await prepared();
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        kind: 'RESPONSIBLE_PERSON',
        attributeId: null,
        role: { newRoleName: 'Здав' },
      });

      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        kind: 'DATE',
        attributeId: null,
        role: null,
      });

      expect(await f.queries.getTemplate('template-1')).toMatchObject({
        ok: true,
        value: { fieldRoles: [], roles: [{ name: 'Здав' }] },
      });
    });

    it('renames a role and rejects a taken or invalid name', async () => {
      const f = await prepared();
      const first = await f.roles.create({ templateId: 'template-1', list: null, name: 'Здав' });
      await f.roles.create({ templateId: 'template-1', list: null, name: 'Прийняв' });
      if (!first.ok) throw new Error('role not created');

      expect(
        await f.roles.rename({
          templateId: 'template-1',
          roleId: first.value.id,
          name: ' Передав ',
        }),
      ).toEqual({ ok: true, value: undefined });
      expect((await rolesOf(f))[0]?.name).toBe('Передав');
      expect(
        await f.roles.rename({ templateId: 'template-1', roleId: first.value.id, name: 'ПРИЙНЯВ' }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_NAME_TAKEN' } });
      expect(
        await f.roles.rename({ templateId: 'template-1', roleId: first.value.id, name: '  ' }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_NAME_INVALID' } });
      expect(
        await f.roles.rename({ templateId: 'template-1', roleId: 'missing', name: 'Х' }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_NOT_FOUND' } });
      expect(
        await f.roles.rename({ templateId: 'template-1', roleId: first.value.id, name: 'передав' }),
      ).toEqual({ ok: true, value: undefined });
    });

    it('deleting a role turns its fields into text and drops their case and attribute', async () => {
      const f = await prepared();
      const rank = await attribute(f, 'Звання');
      const gave = await f.roles.create({ templateId: 'template-1', list: null, name: 'Здав' });
      const took = await f.roles.create({ templateId: 'template-1', list: null, name: 'Прийняв' });
      if (!gave.ok || !took.ok) throw new Error('roles not created');
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        kind: 'RESPONSIBLE_PERSON',
        attributeId: null,
        role: { roleId: gave.value.id },
      });
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'Звання',
        kind: 'PERSON_ATTRIBUTE',
        attributeId: rank,
        role: { roleId: gave.value.id },
      });
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ_2',
        kind: 'RESPONSIBLE_PERSON',
        attributeId: null,
        role: { roleId: took.value.id },
      });
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ',
        grammaticalCase: 'DATIVE',
      });
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'Звання',
        grammaticalCase: 'DATIVE',
      });
      await f.manage.setFieldCase({
        templateId: 'template-1',
        list: null,
        name: 'ПІБ_2',
        grammaticalCase: 'GENITIVE',
      });

      expect(await f.roles.delete({ templateId: 'template-1', roleId: gave.value.id })).toEqual({
        ok: true,
        value: undefined,
      });

      expect(await f.queries.getTemplate('template-1')).toMatchObject({
        ok: true,
        value: {
          roles: [{ name: 'Прийняв' }],
          fieldKinds: [{ list: null, name: 'ПІБ_2', kind: 'RESPONSIBLE_PERSON' }],
          fieldCases: [{ list: null, name: 'ПІБ_2', grammaticalCase: 'GENITIVE' }],
          fieldRoles: [{ list: null, name: 'ПІБ_2', roleId: took.value.id }],
        },
      });
      expect(
        f.sqlite
          .prepare('SELECT COUNT(*) AS count FROM document_template_person_attribute_fields')
          .get(),
      ).toEqual({ count: 0 });
    });

    it('rejects a role in a list the template does not have', async () => {
      const f = await prepared();

      expect(
        await f.roles.create({ templateId: 'template-1', list: 'Немає', name: 'Здав' }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_FIELD_NOT_FOUND' } });
      expect(
        await f.roles.create({ templateId: 'missing', list: null, name: 'Здав' }),
      ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    });
  });
});

describe('GenerateDocument with a source operation', () => {
  const D = 'doc-d';
  const emptyValues = { fields: { Склад: 'Склад' }, lists: {} };

  async function importTemplate(f: ReturnType<typeof flow>, name: string): Promise<string> {
    const imported = await f.manage.import({
      fileName: `${name}.docx`,
      bytes: buildDocx(paragraph('Здав: {Здав}') + paragraph('Місце: {Склад}')),
    });
    if (!imported.ok) throw new Error(imported.error.code);
    const id = imported.value.id;
    for (const setting of [
      { list: null, name: 'Здав', kind: 'RESPONSIBLE_PERSON', role: { newRoleName: 'Здав' } },
      { list: null, name: 'Склад', kind: 'LOCATION', role: null },
    ] as const) {
      const saved = await f.manage.setFieldKind({ templateId: id, attributeId: null, ...setting });
      if (!saved.ok) throw new Error(saved.error.code);
    }
    return id;
  }

  async function prepared() {
    const f = flow();
    seedConfiguration(f.sqlite);
    f.sqlite.exec(`
      INSERT INTO documents (id, document_type_id, status_id)
      VALUES ('${D}', 'demand-invoice', 'drafted'), ('doc-e', 'demand-invoice', 'drafted');
      INSERT INTO locations (id, name) VALUES ('loc-a', 'А'), ('loc-b', 'Б');
    `);
    const templateId = await importTemplate(f, 'Акт');
    const roleId = roleOf(f, templateId);
    const operation = (
      id: string,
      basisDocumentIds: readonly string[],
      typeId = 'issue-to-unit',
    ) => {
      f.sqlite
        .prepare(
          `INSERT INTO operations (id, operation_type_id, state, operation_date, source_location_id, destination_location_id)
           VALUES (?, ?, 'DRAFT', '2026-10-01', 'loc-a', 'loc-b')`,
        )
        .run(id, typeId);
      for (const documentId of basisDocumentIds)
        f.sqlite
          .prepare(
            'INSERT INTO operation_basis_documents (operation_id, document_id) VALUES (?, ?)',
          )
          .run(id, documentId);
    };
    operation('op-transfer', [D]);
    return { f, templateId, roleId, operation };
  }

  function roleOf(f: ReturnType<typeof flow>, templateId: string): string {
    return (
      f.sqlite
        .prepare('SELECT id FROM document_template_roles WHERE template_id = ?')
        .get(templateId) as { id: string }
    ).id;
  }

  const rows = (f: ReturnType<typeof flow>, table: string) =>
    f.sqlite.prepare(`SELECT * FROM ${table}`).all();
  const count = (f: ReturnType<typeof flow>, table: string) =>
    (f.sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;
  const invalid = {
    ok: false,
    error: {
      code: 'GENERATION_SOURCE_INVALID',
      message: 'Операцію-джерело не знайдено серед операцій документа',
    },
  };
  const noChoices = { roleSides: [], fieldSources: [] };

  it('stores the file, the chosen sides and the source operation in one transaction', async () => {
    const { f, templateId, roleId } = await prepared();
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: {
        operationId: 'op-transfer',
        roleSides: [{ roleId, side: 'SOURCE' }],
        fieldSources: [{ field: 'Склад', source: 'DESTINATION' }],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(rows(f, 'document_template_role_sides')).toEqual([
      { role_id: roleId, operation_type_id: 'issue-to-unit', side: 'SOURCE' },
    ]);
    expect(rows(f, 'document_template_field_sources')).toEqual([
      {
        template_id: templateId,
        operation_type_id: 'issue-to-unit',
        field_name: 'Склад',
        source: 'DESTINATION',
      },
    ]);
    expect(rows(f, 'generated_document_operations')).toEqual([
      { generated_document_id: result.value.id, operation_id: 'op-transfer' },
    ]);
  });

  it('accepts a source operation whose second basis is the document', async () => {
    const { f, templateId, operation } = await prepared();
    operation('op-both', ['doc-e', D]);
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: { operationId: 'op-both', ...noChoices },
    });
    expect(result.ok).toBe(true);
    expect(rows(f, 'generated_document_operations')).toMatchObject([{ operation_id: 'op-both' }]);
  });

  it('refuses a source operation that is not the basis of the document and writes nothing', async () => {
    const { f, templateId, operation } = await prepared();
    operation('op-elsewhere', ['doc-e']);
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: { operationId: 'op-elsewhere', ...noChoices },
    });
    expect(result).toEqual(invalid);
    expect(count(f, 'generated_documents')).toBe(0);
    expect(count(f, 'document_template_role_sides')).toBe(0);
    expect(count(f, 'generated_document_operations')).toBe(0);
  });

  it('refuses a source without a document', async () => {
    const { f, templateId } = await prepared();
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: null,
      source: { operationId: 'op-transfer', ...noChoices },
    });
    expect(result).toEqual(invalid);
    expect(count(f, 'generated_documents')).toBe(0);
  });

  it('refuses a deleted source operation and writes nothing', async () => {
    const { f, templateId } = await prepared();
    f.sqlite.prepare('DELETE FROM operations WHERE id = ?').run('op-transfer');
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: { operationId: 'op-transfer', ...noChoices },
    });
    expect(result).toEqual(invalid);
    expect(count(f, 'generated_documents')).toBe(0);
    expect(count(f, 'generated_document_operations')).toBe(0);
  });

  it('refuses a side for a role of another template', async () => {
    const { f, templateId } = await prepared();
    const otherTemplateId = await importTemplate(f, 'Інший');
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: {
        operationId: 'op-transfer',
        roleSides: [{ roleId: roleOf(f, otherTemplateId), side: 'SOURCE' }],
        fieldSources: [],
      },
    });
    expect(result).toEqual(invalid);
    expect(count(f, 'generated_documents')).toBe(0);
    expect(count(f, 'document_template_role_sides')).toBe(0);
  });

  it('replaces an earlier choice for the same template and operation type', async () => {
    const { f, templateId, roleId } = await prepared();
    const generate = (side: 'SOURCE' | 'DESTINATION', source: 'SOURCE' | 'DESTINATION') =>
      f.generate.generate({
        templateId,
        values: emptyValues,
        title: 'Накладна',
        documentId: D,
        source: {
          operationId: 'op-transfer',
          roleSides: [{ roleId, side }],
          fieldSources: [{ field: 'Склад', source }],
        },
      });
    expect((await generate('SOURCE', 'SOURCE')).ok).toBe(true);
    expect((await generate('DESTINATION', 'DESTINATION')).ok).toBe(true);
    expect(rows(f, 'document_template_role_sides')).toEqual([
      { role_id: roleId, operation_type_id: 'issue-to-unit', side: 'DESTINATION' },
    ]);
    expect(rows(f, 'document_template_field_sources')).toMatchObject([{ source: 'DESTINATION' }]);
    expect(count(f, 'generated_documents')).toBe(2);
    expect(count(f, 'generated_document_operations')).toBe(2);
  });

  it('keeps the last of duplicate entries for one role', async () => {
    const { f, templateId, roleId } = await prepared();
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: {
        operationId: 'op-transfer',
        roleSides: [
          { roleId, side: 'SOURCE' },
          { roleId, side: 'DESTINATION' },
        ],
        fieldSources: [],
      },
    });
    expect(result.ok).toBe(true);
    expect(rows(f, 'document_template_role_sides')).toMatchObject([{ side: 'DESTINATION' }]);
  });

  it('drops the choices with the template and the source link with the operation', async () => {
    const { f, templateId, roleId } = await prepared();
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: {
        operationId: 'op-transfer',
        roleSides: [{ roleId, side: 'SOURCE' }],
        fieldSources: [{ field: 'Склад', source: 'SOURCE' }],
      },
    });
    expect(result.ok).toBe(true);
    f.sqlite.prepare('DELETE FROM operations WHERE id = ?').run('op-transfer');
    expect(count(f, 'generated_document_operations')).toBe(0);
    expect(count(f, 'generated_documents')).toBe(1);
    f.sqlite.prepare('UPDATE generated_documents SET template_id = NULL').run();
    f.sqlite.prepare('DELETE FROM document_templates WHERE id = ?').run(templateId);
    expect(count(f, 'document_template_role_sides')).toBe(0);
    expect(count(f, 'document_template_field_sources')).toBe(0);
  });

  it('generates as before without a source', async () => {
    const { f, templateId } = await prepared();
    const result = await f.generate.generate({
      templateId,
      values: emptyValues,
      title: 'Накладна',
      documentId: D,
      source: null,
    });
    expect(result.ok).toBe(true);
    expect(count(f, 'generated_documents')).toBe(1);
    expect(count(f, 'generated_document_operations')).toBe(0);
    expect(count(f, 'document_template_role_sides')).toBe(0);
    expect(count(f, 'document_template_field_sources')).toBe(0);
  });
});

describe('share service fields in a generated document', () => {
  const today = '2026-10-22';

  async function templateWithServiceFields(f: ReturnType<typeof flow>) {
    await f.manage.import({
      fileName: 'Акт.docx',
      bytes: buildDocx(paragraph('Початок: {Початок}') + paragraph('Термін: {Термін}')),
    });
    for (const [name, kind] of [
      ['Початок', 'INVENTORY_SERVICE_START'],
      ['Термін', 'INVENTORY_SERVICE_TERM'],
    ] as const) {
      expect(
        await f.manage.setFieldKind({
          templateId: 'template-1',
          list: null,
          name,
          kind,
          attributeId: null,
          role: null,
        }),
      ).toEqual({ ok: true, value: undefined });
    }
  }

  async function generateFor(f: ReturnType<typeof flow>, servedSince: string | null) {
    const service = await new TemplateServiceQueries(() => today).values({ dates: [servedSince] });
    if (!service.ok) throw new Error('service values');
    const { start, term } = service.value.values[0];
    const created = await f.generate.generate({
      templateId: 'template-1',
      title: 'Акт',
      documentId: null,
      source: null,
      values: { fields: { Початок: start, Термін: term }, lists: {} },
    });
    if (!created.ok) throw new Error(created.error.code);
    return created.value.id;
  }

  it('writes the start and the term of a share into the file and keeps them when settings change', async () => {
    const f = flow();
    await templateWithServiceFields(f);
    const id = await generateFor(f, '2024-07-17');

    const file = await f.queries.readFile(id);
    if (!file.ok) throw new Error('file missing');
    const xml = new PizZip(file.value.bytes).file('word/document.xml')?.asText();
    expect(xml).toContain('17.07.2024');
    expect(xml).toContain('2 роки 3 місяці 5 днів');
    const valuesBefore = await f.queries.getValues(id);

    for (const name of ['Початок', 'Термін']) {
      await f.manage.setFieldKind({
        templateId: 'template-1',
        list: null,
        name,
        kind: 'TEXT',
        attributeId: null,
        role: null,
      });
    }

    const fileAfter = await f.queries.readFile(id);
    if (!fileAfter.ok) throw new Error('file missing');
    expect(Buffer.from(fileAfter.value.bytes).equals(Buffer.from(file.value.bytes))).toBe(true);
    expect(await f.queries.getValues(id)).toEqual(valuesBefore);
    expect(valuesBefore).toMatchObject({
      ok: true,
      value: { values: { fields: { Початок: '17.07.2024', Термін: '2 роки 3 місяці 5 днів' } } },
    });
  });

  it('generates with two empty texts for a share in storage', async () => {
    const f = flow();
    await templateWithServiceFields(f);

    const id = await generateFor(f, null);

    expect(await f.queries.getValues(id)).toMatchObject({
      ok: true,
      value: { values: { fields: { Початок: '', Термін: '' } } },
    });
  });
});
