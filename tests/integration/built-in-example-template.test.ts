import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import PizZip from 'pizzip';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTemplateForm } from '../../src/domain/document-templates';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTemplateReader } from '../../src/infrastructure/database/document-templates/sqlite-document-template-reader';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import { createSchema5Database } from '../support/schema-5-database';

type BuiltInTemplateRow = {
  readonly id: string;
  readonly name: string;
  readonly sourceFileName: string;
  readonly sourceBytes: Buffer;
  readonly sourceSha256: string;
};

const temporaryDirectories = new Set<string>();

afterEach(() => {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  temporaryDirectories.clear();
});

function builtInTemplate(sqlite: BetterSqlite3.Database): BuiltInTemplateRow | null {
  const rows = sqlite
    .prepare(
      `SELECT id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes,
        source_sha256 AS sourceSha256
      FROM document_templates`,
    )
    .all() as BuiltInTemplateRow[];
  expect(rows).toHaveLength(1);
  return rows[0] ?? null;
}

describe('built-in example document template', () => {
  it('seeds one named DOCX in a fresh database with only manual text settings', () => {
    const context = openDatabase(':memory:');
    try {
      const template = builtInTemplate(context.sqlite);
      if (template === null) return;
      expect(template).toMatchObject({
        name: 'Навчальний приклад шаблону',
        sourceFileName: 'Навчальний приклад шаблону.docx',
      });

      const engine = new DocxtemplaterTemplateEngine();
      const tags = engine.readTags(template.sourceBytes);
      expect(tags.ok).toBe(true);
      if (!tags.ok) return;
      expect(buildTemplateForm(tags.value)).toEqual({
        ok: true,
        value: {
          fields: [
            'Назва документа',
            'Дата документа',
            'Відповідальна особа',
            'Багаторядкова примітка',
            'Перелік через кому',
          ],
          lists: [
            { name: 'Учасники в рядку', columns: ['Учасник'] },
            { name: 'Абзаци', columns: ['Заголовок', 'Опис'] },
            { name: 'Марковані пункти', columns: ['Пункт'] },
            { name: 'Нумеровані кроки', columns: ['Крок'] },
            {
              name: 'Табличні рядки',
              columns: ['Номер', 'Найменування', 'Кількість', 'Примітка'],
            },
          ],
        },
      });

      const settings = new SqliteDocumentTemplateReader(context.sqlite).settings(template.id);
      expect(settings).toEqual({
        ok: true,
        value: {
          listFieldKinds: [],
          listFieldCases: [],
          listRoles: [],
          listFieldRoles: [],
        },
      });
      const settingTables = [
        'document_template_field_kinds',
        'document_template_person_attribute_fields',
        'document_template_inventory_attribute_fields',
        'document_template_operation_quantity_fields',
        'document_template_field_cases',
        'document_template_roles',
        'document_template_field_roles',
        'document_template_role_sides',
        'document_template_field_sources',
      ];
      for (const table of settingTables) {
        expect
          .soft(
            context.sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get(),
            `${table} stays empty`,
          )
          .toEqual({ count: 0 });
      }
    } finally {
      context.close();
    }
  });

  it('stores exactly the reviewed repository DOCX and its SHA-256', () => {
    const context = openDatabase(':memory:');
    try {
      const template = builtInTemplate(context.sqlite);
      if (template === null) return;
      const reviewedSource = readFileSync(resolve('assets/document-template-example.docx'));
      expect(template.sourceBytes).toEqual(reviewedSource);
      expect(template.sourceSha256).toBe(
        createHash('sha256').update(reviewedSource).digest('hex'),
      );
    } finally {
      context.close();
    }
  });

  it('renders representative values through every example without leaving template marks', () => {
    const context = openDatabase(':memory:');
    try {
      const template = builtInTemplate(context.sqlite);
      if (template === null) return;
      const rendered = new DocxtemplaterTemplateEngine().render(template.sourceBytes, {
        'Назва документа': 'Акт перевірки',
        'Дата документа': '25.10.2026',
        'Відповідальна особа': 'Олена Коваль',
        'Багаторядкова примітка': 'Перший рядок\nДругий рядок',
        'Перелік через кому': 'склад, клас, медичний пункт',
        'Учасники в рядку': [
          { Учасник: 'Олена Коваль' },
          { Учасник: 'Андрій Бондар' },
          { Учасник: 'Марія Левченко' },
        ],
        Абзаци: [
          { Заголовок: 'Підготовка', Опис: 'Перевірити вихідні дані' },
          { Заголовок: 'Завершення', Опис: 'Відкрити сформований файл' },
        ],
        'Марковані пункти': [{ Пункт: 'Стіл' }, { Пункт: 'Стілець' }, { Пункт: 'Шафа' }],
        'Нумеровані кроки': [
          { Крок: 'Відкрити шаблон' },
          { Крок: 'Заповнити поля' },
          { Крок: 'Перевірити результат' },
        ],
        'Табличні рядки': [
          { Номер: '1', Найменування: 'Стіл', Кількість: '2', Примітка: 'Склад' },
          { Номер: '2', Найменування: 'Лампа', Кількість: '4', Примітка: 'Клас' },
        ],
      });
      expect(rendered.ok).toBe(true);
      if (!rendered.ok) return;
      const xml = new PizZip(rendered.value).file('word/document.xml')?.asText() ?? '';
      const visibleText = xml.replace(/<[^>]+>/gu, '');
      const paragraphs = [...xml.matchAll(/<w:p(?: [^>]*)?>[\s\S]*?<\/w:p>/gu)].map(
        ([paragraph]) => paragraph,
      );
      const runs = [...xml.matchAll(/<w:r(?: [^>]*)?>[\s\S]*?<\/w:r>/gu)].map(
        ([run]) => run,
      );
      const renderedTitleParagraphs = paragraphs.filter((paragraph) =>
        paragraph.includes('Акт перевірки'),
      );
      const renderedTitleRuns = runs.filter((run) => run.includes('Акт перевірки'));
      expect(xml).not.toMatch(/\{[#/]?[^}]+\}/u);
      expect(visibleText).toContain('Акт перевірки');
      expect(visibleText).toContain('Оформлення Word застосовується і до підставлених значень');
      expect(
        renderedTitleParagraphs.some((paragraph) =>
          paragraph.includes('<w:pStyle w:val="Heading2"/>'),
        ),
      ).toBe(true);
      expect(
        renderedTitleParagraphs.some((paragraph) =>
          paragraph.includes('<w:jc w:val="right"/>'),
        ),
      ).toBe(true);
      expect(
        renderedTitleRuns.some(
          (run) =>
            run.includes('<w:b/>') &&
            run.includes('<w:color w:val="7030A0"/>') &&
            run.includes('<w:sz w:val="28"/>'),
        ),
      ).toBe(true);
      expect(renderedTitleRuns.some((run) => run.includes('<w:i/>'))).toBe(true);
      expect(visibleText).toContain('Перший рядок');
      expect(visibleText).toContain('Другий рядок');
      expect(visibleText).toContain('склад, клас, медичний пункт');
      expect(visibleText).toContain('Олена Коваль; Андрій Бондар; Марія Левченко;');
      expect((visibleText.match(/Абзац списку:/g) ?? [])).toHaveLength(2);
      expect((visibleText.match(/Маркований пункт:/g) ?? [])).toHaveLength(3);
      expect((visibleText.match(/Нумерований крок:/g) ?? [])).toHaveLength(3);
      expect((xml.match(/<w:tr>/g) ?? [])).toHaveLength(3);
      expect(visibleText).toContain('Лампа');
    } finally {
      context.close();
    }
  });

  it('does not recreate the example after the user deletes it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'property-accounting-built-in-template-'));
    temporaryDirectories.add(directory);
    const databasePath = join(directory, 'accounting.sqlite');
    const created = openDatabase(databasePath);
    const template = builtInTemplate(created.sqlite);
    if (template === null) {
      created.close();
      return;
    }
    created.sqlite.prepare('DELETE FROM document_templates WHERE id = ?').run(template.id);
    created.close();

    const reopened = openDatabase(databasePath);
    try {
      expect(
        reopened.sqlite.prepare('SELECT COUNT(*) AS count FROM document_templates').get(),
      ).toEqual({ count: 0 });
    } finally {
      reopened.close();
    }
  });

  it('does not add the example while migrating an existing stamp-5 database', () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      createSchema5Database(sqlite);
      createSchema(sqlite);
      expect(sqlite.prepare('SELECT COUNT(*) AS count FROM document_templates').get()).toEqual({
        count: 0,
      });
    } finally {
      sqlite.close();
    }
  });
});
