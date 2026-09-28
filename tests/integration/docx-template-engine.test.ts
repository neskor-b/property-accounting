import { describe, expect, it } from 'vitest';
import type { Element } from '@xmldom/xmldom';
import type { TemplateLayout } from '../../src/domain/document-templates';
import { OoxmlDocxTemplateEngine } from '../../src/infrastructure/docx/ooxml-docx-template-engine';
import { elementChildren, indexSelectableTexts, isElement, listParagraphs, loadDocument, paragraphText, WORD_NS } from '../../src/infrastructure/docx/ooxml-document';
import { buildDocx, emptyNumberedParagraph } from '../support/docx-fixture';

const engine = new OoxmlDocxTemplateEngine();
const manual = { kind: 'MANUAL' as const };
const field = { key: 'name', label: 'Назва', kind: 'TEXT' as const, source: manual };
const list = { key: 'lines', label: 'Рядки', columns: [{ key: 'title', label: 'Назва', kind: 'TEXT' as const, source: manual, autoNumber: false }] };

function layout(change: Partial<TemplateLayout>): TemplateLayout {
  return { formatVersion: 1, fields: [], lists: [], marks: [], repeats: [], ...change };
}

function children(parent: Element, kind: string): Element[] {
  return elementChildren(parent).filter((child) => isElement(child, WORD_NS, kind));
}

function render(source: Uint8Array, marking: TemplateLayout, values: Record<string, unknown>) {
  const reading = engine.readMarkingView(source);
  expect(reading.ok).toBe(true);
  if (!reading.ok) throw new Error(reading.error.message);
  const compiled = engine.compile(source, marking);
  expect(compiled.ok).toBe(true);
  if (!compiled.ok) throw new Error(compiled.error.message);
  expect(engine.inspect(compiled.value)).toMatchObject({ ok: true });
  const rendered = engine.render(compiled.value, values);
  expect(rendered.ok).toBe(true);
  if (!rendered.ok) throw new Error(rendered.error.message);
  return loadDocument(rendered.value).xml;
}

describe('DOCX template engine', () => {
  it('renders one list into a table row and a paragraph repeat', () => {
    const source = buildDocx('<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Назва</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Приклад</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>пункт Приклад</w:t></w:r></w:p>');
    const xml = render(source, layout({
      lists: [list],
      marks: [
        { at: { paragraph: 1, start: 0, end: 7 }, target: { list: 'lines', column: 'title' } },
        { at: { paragraph: 2, start: 6, end: 13 }, target: { list: 'lines', column: 'title' } },
      ],
      repeats: [
        { kind: 'TABLE_ROW', list: 'lines', table: 0, row: 1, removeRows: [] },
        { kind: 'PARAGRAPHS', list: 'lines', firstParagraph: 2, lastParagraph: 2, removeParagraphs: [] },
      ],
    }), { lines: [{ title: 'Перший' }, { title: 'Другий' }, { title: 'Третій' }] });
    const table = xml.getElementsByTagNameNS(WORD_NS, 'tbl').item(0);
    if (!table) throw new Error('Missing table');
    const index = indexSelectableTexts(xml);
    expect(children(table, 'tr').map((row) => paragraphText(children(children(row, 'tc')[0], 'p')[0], index)))
      .toEqual(['Назва', 'Перший', 'Другий', 'Третій']);
    expect(listParagraphs(xml).filter((paragraph) => paragraph.parentNode?.nodeName === 'w:body').map((paragraph) => paragraphText(paragraph, index)))
      .toEqual(['пункт Перший', 'пункт Другий', 'пункт Третій']);
  });

  it('renders a numbered paragraph repeat as separate paragraphs', () => {
    const source = buildDocx(emptyNumberedParagraph.replace('</w:p>', '<w:r><w:t>пункт Приклад</w:t></w:r></w:p>'));
    const xml = render(source, layout({
      lists: [list],
      marks: [{ at: { paragraph: 0, start: 6, end: 13 }, target: { list: 'lines', column: 'title' } }],
      repeats: [{ kind: 'PARAGRAPHS', list: 'lines', firstParagraph: 0, lastParagraph: 0, removeParagraphs: [] }],
    }), { lines: [{ title: 'А' }, { title: 'Б' }, { title: 'В' }] });
    const paragraphs = listParagraphs(xml);
    const index = indexSelectableTexts(xml);
    expect(paragraphs.map((paragraph) => paragraphText(paragraph, index))).toEqual(['пункт А', 'пункт Б', 'пункт В']);
    expect(paragraphs.every((paragraph) => children(children(paragraph, 'pPr')[0], 'numPr').length === 1)).toBe(true);
  });

  it('renders braces and XML specials literally', () => {
    const xml = render(buildDocx('<w:p><w:r><w:t>Приклад</w:t></w:r></w:p>'), layout({
      fields: [field], marks: [{ at: { paragraph: 0, start: 0, end: 7 }, target: { field: 'name' } }],
    }), { name: '{x} <a> & "b"' });
    expect(paragraphText(listParagraphs(xml)[0], indexSelectableTexts(xml))).toBe('{x} <a> & "b"');
  });

  it('renders multiline text with line breaks', () => {
    const xml = render(buildDocx('<w:p><w:r><w:t>Приклад</w:t></w:r></w:p>'), layout({
      fields: [{ ...field, kind: 'MULTILINE_TEXT' }],
      marks: [{ at: { paragraph: 0, start: 0, end: 7 }, target: { field: 'name' } }],
    }), { name: 'a\nb' });
    const runs = children(listParagraphs(xml)[0], 'r');
    expect(runs.flatMap((run) => elementChildren(run).filter((child) => isElement(child, WORD_NS, 't') || isElement(child, WORD_NS, 'br')).map((child) => child.localName === 'br' ? 'BREAK' : child.textContent)))
      .toEqual(['a', 'BREAK', 'b']);
  });

  it('renders empty values as nothing', () => {
    const xml = render(buildDocx('<w:p><w:r><w:t>до Приклад після</w:t></w:r></w:p>'), layout({
      fields: [field], marks: [{ at: { paragraph: 0, start: 3, end: 10 }, target: { field: 'name' } }],
    }), { name: null });
    expect(paragraphText(listParagraphs(xml)[0], indexSelectableTexts(xml))).toBe('до  після');
  });

  it('returns typed failures for invalid templates and render data', () => {
    const bad = Buffer.from('bad zip');
    expect(engine.readMarkingView(bad)).toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_UNREADABLE' } });
    expect(engine.compile(bad, layout({}))).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
    expect(engine.inspect(bad)).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
    expect(engine.render(bad, {})).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
  });

  it('rejects an unclosed loop during inspection', () => {
    const malformed = buildDocx('<w:p><w:r><w:t>{#lines}пункт</w:t></w:r></w:p>');
    expect(engine.inspect(malformed)).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
  });
});
