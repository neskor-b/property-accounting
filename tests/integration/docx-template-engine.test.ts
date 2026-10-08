import { describe, expect, it } from 'vitest';
import PizZip from 'pizzip';
import { buildTemplateForm } from '../../src/domain/document-templates';
import { DocxtemplaterTemplateEngine } from '../../src/infrastructure/docx/docxtemplater-template-engine';
import {
  buildDocx,
  buildDocxWithHeader,
  numberedParagraph,
  paragraph,
  tableList,
} from '../support/docx-fixture';

const engine = new DocxtemplaterTemplateEngine();
const read = (body: string) => engine.readTags(buildDocx(body));
const xmlOf = (bytes: Uint8Array): string =>
  new PizZip(bytes).file('word/document.xml')?.asText() ?? '';
const render = (body: string, values: Record<string, unknown>): string => {
  const result = engine.render(buildDocx(body), values);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.message);
  return xmlOf(result.value);
};

describe('DOCX template engine', () => {
  it('reads a tag split across three runs as one field', () => {
    const source =
      '<w:p><w:r><w:t>{П</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>ІБ ко</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>мандира}</w:t></w:r></w:p>';
    expect(read(source)).toMatchObject({
      ok: true,
      value: [{ kind: 'FIELD', name: 'ПІБ командира' }],
    });
    expect(render(source, { 'ПІБ командира': 'Іван Петренко' })).toContain('Іван Петренко');
  });

  it('explains a table loop closed outside the table in Ukrainian', () => {
    const malformed =
      '<w:tbl><w:tr><w:tc>' +
      paragraph('{#Рядки}{Назва}') +
      '</w:tc></w:tr></w:tbl>' +
      paragraph('{/Рядки}');
    const result = read(malformed);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'TEMPLATE_MARKUP_INVALID',
        issues: [{ problem: 'SYNTAX', explanation: expect.any(String) }],
      },
    });
    if (!result.ok && result.error.code === 'TEMPLATE_MARKUP_INVALID') {
      expect(result.error.issues[0].explanation).not.toMatch(/[A-Za-z]{3,}/);
      expect(result.error.issues[0].explanation).toMatch(/спис|таблиц/iu);
    }
  });

  it('reads a table row list', () => {
    expect(read(tableList('Позиції', 'Назва'))).toMatchObject({
      ok: true,
      value: [{ kind: 'LIST', name: 'Позиції', children: [{ kind: 'FIELD', name: 'Назва' }] }],
    });
  });

  it('reads fields from the body and header', () => {
    expect(
      engine.readTags(buildDocxWithHeader(paragraph('{ПІБ}'), paragraph('{Посада}'))),
    ).toMatchObject({
      ok: true,
      value: [
        { kind: 'FIELD', name: 'ПІБ' },
        { kind: 'FIELD', name: 'Посада' },
      ],
    });
  });

  it('reads a paragraph list around a numbered paragraph', () => {
    expect(
      read(paragraph('{#Позиції}') + numberedParagraph('{Назва}') + paragraph('{/Позиції}')),
    ).toMatchObject({
      ok: true,
      value: [{ kind: 'LIST', name: 'Позиції', children: [{ kind: 'FIELD', name: 'Назва' }] }],
    });
  });

  it('combines columns from repeated list occurrences discovered by InspectModule', () => {
    const tags = read(
      tableList('Позиції', 'Назва') +
        paragraph('{#Позиції}') +
        paragraph('{Кількість}') +
        paragraph('{/Позиції}'),
    );
    expect(tags.ok).toBe(true);
    if (!tags.ok) return;
    expect(buildTemplateForm(tags.value)).toEqual({
      ok: true,
      value: {
        fields: [],
        lists: [{ name: 'Позиції', columns: ['Назва', 'Кількість'] }],
      },
    });
  });

  it('renders one list into a table row and a paragraph repeat', () => {
    const body =
      tableList('Позиції', 'Назва') +
      paragraph('{#Позиції}') +
      paragraph('пункт {Назва}') +
      paragraph('{/Позиції}');
    const xml = render(body, { Позиції: [{ Назва: 'А' }, { Назва: 'Б' }, { Назва: 'В' }] });
    expect((xml.match(/<w:tr>/g) ?? []).length).toBe(3);
    expect((xml.match(/пункт /g) ?? []).length).toBe(3);
    expect(xml).toContain('пункт А');
    expect(xml).toContain('пункт В');
  });

  it('renders a numbered paragraph list as separate numbered paragraphs', () => {
    const xml = render(
      paragraph('{#Позиції}') + numberedParagraph('пункт {Назва}') + paragraph('{/Позиції}'),
      {
        Позиції: [{ Назва: 'А' }, { Назва: 'Б' }, { Назва: 'В' }],
      },
    );
    expect((xml.match(/<w:numPr>/g) ?? []).length).toBe(3);
    expect((xml.match(/пункт /g) ?? []).length).toBe(3);
  });

  it('reports an unclosed tag in Ukrainian', () => {
    expect(read(paragraph('{ПІБ'))).toMatchObject({
      ok: false,
      error: {
        code: 'TEMPLATE_MARKUP_INVALID',
        issues: [{ problem: 'SYNTAX', explanation: expect.stringMatching(/^Мітку не закрито/) }],
      },
    });
  });

  it('reports an inverted section as unsupported', () => {
    expect(read(paragraph('{^x}{/x}'))).toMatchObject({
      ok: true,
      value: [{ kind: 'UNSUPPORTED', name: 'x', raw: '^x' }],
    });
  });

  it('reports a raw XML tag as unsupported', () => {
    expect(read(paragraph('{@xml}'))).toMatchObject({
      ok: true,
      value: [{ kind: 'UNSUPPORTED', name: 'xml', raw: '@xml' }],
    });
  });

  it('rejects the current-scope dot tag that cannot be filled as a named field', () => {
    expect(read(paragraph('{.}'))).toMatchObject({
      ok: true,
      value: [{ kind: 'UNSUPPORTED', name: '.', raw: '.' }],
    });
  });

  it('rejects a current-scope loop before offering rows that docxtemplater would omit', () => {
    const tags = read(paragraph('{#.}') + paragraph('{Назва}') + paragraph('{/.}'));
    expect(tags).toMatchObject({
      ok: true,
      value: [{ kind: 'UNSUPPORTED', name: '.', raw: '#.' }],
    });
    if (!tags.ok) return;
    expect(buildTemplateForm(tags.value)).toMatchObject({
      ok: false,
      error: {
        code: 'TEMPLATE_MARKUP_INVALID',
        issues: [
          {
            tag: '#.',
            problem: 'UNSUPPORTED_TAG',
            explanation: 'Мітка {#.} посилається на весь поточний контекст і не підтримується',
          },
        ],
      },
    });
  });

  it('reports a stray closing brace in ordinary text', () => {
    expect(read(paragraph('див. 5}'))).toMatchObject({
      ok: false,
      error: { issues: [{ problem: 'SYNTAX', explanation: expect.stringMatching(/^Зайва/) }] },
    });
  });

  it('renders braces and xml specials literally', () => {
    const xml = render(paragraph('{ПІБ}'), { ПІБ: '{x} <a> & "b"' });
    expect(xml).toContain('{x} &lt;a&gt; &amp; &quot;b&quot;');
  });

  it('keeps line breaks in a field value', () => {
    const xml = render(paragraph('{Примітка}'), { Примітка: 'рядок 1\nрядок 2' });
    expect(xml).toContain('рядок 1');
    expect(xml).toContain('<w:br/>');
    expect(xml).toContain('рядок 2');
  });

  it('reports unreadable archives and a missing document part', () => {
    expect(engine.readTags(Buffer.from('bad zip'))).toMatchObject({
      ok: false,
      error: { code: 'TEMPLATE_SOURCE_UNREADABLE' },
    });
    expect(
      engine.readTags(new PizZip().file('other.xml', '<x/>').generate({ type: 'uint8array' })),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_UNREADABLE' } });
  });
});
