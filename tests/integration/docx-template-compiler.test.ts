import { describe, expect, it } from 'vitest';
import type { Element } from '@xmldom/xmldom';
import type { TemplateLayout } from '../../src/domain/document-templates';
import { compileTemplate } from '../../src/infrastructure/docx/ooxml-template-compiler';
import { elementChildren, indexSelectableTexts, isElement, listParagraphs, loadDocument, paragraphText, WORD_NS } from '../../src/infrastructure/docx/ooxml-document';
import { buildDocx, emptyNumberedParagraph, splitRunsParagraph, textBoxParagraph, twoRowHeaderTable } from '../support/docx-fixture';

const field = { key: 'f1', label: 'Особа', kind: 'TEXT' as const, source: { kind: 'MANUAL' as const } };
const list = { key: 'l1', label: 'Рядки', columns: [{ key: 'c1', label: 'Назва', kind: 'TEXT' as const, source: { kind: 'MANUAL' as const }, autoNumber: false }] };

function layout(change: Partial<TemplateLayout>): TemplateLayout {
  return { formatVersion: 1, fields: [], lists: [], marks: [], repeats: [], ...change };
}

function compiled(source: Uint8Array, marking: TemplateLayout) {
  const result = compileTemplate(source, marking);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.message);
  return loadDocument(result.value).xml;
}

function children(parent: Element, kind: string): Element[] {
  return elementChildren(parent).filter((child) => isElement(child, WORD_NS, kind));
}

describe('DOCX template compiler', () => {
  it('compiles a field spanning three runs and keeps the first run\'s formatting', () => {
    const paragraphXml = '<w:p><w:r><w:t>Прошу передати від </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Москал</w:t></w:r><w:r><w:t>енка Євгенія </w:t></w:r><w:r><w:t>Васильовича</w:t></w:r></w:p>';
    const xml = compiled(buildDocx(paragraphXml), layout({
      fields: [field], marks: [{ at: { paragraph: 0, start: 19, end: 49 }, target: { field: 'f1' } }],
    }));
    const paragraph = listParagraphs(xml)[0];
    expect(paragraphText(paragraph, indexSelectableTexts(xml))).toBe('Прошу передати від {f1}');
    const boldRun = children(paragraph, 'r')[1];
    expect(children(boldRun, 'rPr')[0]?.getElementsByTagNameNS(WORD_NS, 'b').length).toBe(1);
    expect(children(boldRun, 't')[0]?.textContent).toBe('{f1}');
    expect(children(boldRun, 't')[0]?.getAttribute('xml:space')).toBe('preserve');
  });

  it('compiles two fields in one paragraph regardless of order in layout', () => {
    const body = '<w:p><w:r><w:t>Іван та Петро</w:t></w:r></w:p>';
    const xml = compiled(buildDocx(body), layout({
      fields: [field, { ...field, key: 'f2' }],
      marks: [
        { at: { paragraph: 0, start: 8, end: 13 }, target: { field: 'f2' } },
        { at: { paragraph: 0, start: 0, end: 4 }, target: { field: 'f1' } },
      ],
    }));
    expect(paragraphText(listParagraphs(xml)[0], indexSelectableTexts(xml))).toBe('{f1} та {f2}');
  });

  it('compiles a row repeat and removes example rows', () => {
    const xml = compiled(buildDocx(twoRowHeaderTable), layout({
      lists: [list],
      marks: [{ at: { paragraph: 9, start: 0, end: 4 }, target: { list: 'l1', column: 'c1' } }],
      repeats: [{ kind: 'TABLE_ROW', list: 'l1', table: 0, row: 3, removeRows: [2, 4] }],
    }));
    const table = xml.getElementsByTagNameNS(WORD_NS, 'tbl').item(0);
    if (!table) throw new Error('Expected a table');
    const rows = children(table, 'tr');
    expect(rows).toHaveLength(3);
    const cells = children(rows[2], 'tc');
    expect(children(cells[0], 'p')).toHaveLength(1);
    const index = indexSelectableTexts(xml);
    expect(paragraphText(children(cells[0], 'p')[0], index)).toBe('{-w:tr l1}{c1}');
    expect(paragraphText(children(cells[2], 'p')[0], index)).toBe('Р4К3{/l1}');
  });

  it('wraps a paragraph repeat in marker paragraphs without numbering', () => {
    const xml = compiled(buildDocx(`<w:p><w:r><w:t>Вступ</w:t></w:r></w:p>${emptyNumberedParagraph}<w:p><w:r><w:t>Приклад</w:t></w:r></w:p>`), layout({
      lists: [list], repeats: [{ kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 1, lastParagraph: 1, removeParagraphs: [2] }],
    }));
    const paragraphs = listParagraphs(xml);
    const index = indexSelectableTexts(xml);
    expect(paragraphs.map((paragraph) => paragraphText(paragraph, index))).toEqual(['Вступ', '{#l1}', '', '{/l1}']);
    expect(children(children(paragraphs[1], 'pPr')[0], 'numPr')).toHaveLength(0);
    expect(children(children(paragraphs[3], 'pPr')[0], 'numPr')).toHaveLength(0);
  });

  it('gives a filled empty paragraph its paragraph-mark font', () => {
    const xml = compiled(buildDocx(emptyNumberedParagraph), layout({
      fields: [field], marks: [{ at: { paragraph: 0, start: 0, end: 0 }, target: { field: 'f1' } }],
    }));
    const paragraph = listParagraphs(xml)[0];
    expect(paragraphText(paragraph, indexSelectableTexts(xml))).toBe('{f1}');
    const run = children(paragraph, 'r')[0];
    expect(children(run, 'rPr')[0]?.getElementsByTagNameNS(WORD_NS, 'rFonts').item(0)?.getAttributeNS(WORD_NS, 'ascii')).toBe('Times New Roman');
  });

  it('fills an empty selectable anchor without altering excluded text-box text', () => {
    const xml = compiled(buildDocx(textBoxParagraph), layout({
      fields: [field], marks: [{ at: { paragraph: 0, start: 0, end: 0 }, target: { field: 'f1' } }],
    }));
    const paragraphs = listParagraphs(xml);
    const index = indexSelectableTexts(xml);
    expect(paragraphText(paragraphs[0], index)).toBe('{f1}');
    expect(paragraphText(paragraphs[1], index)).toBe('Напис у рамці');
    expect(Array.from(xml.getElementsByTagNameNS(WORD_NS, 'txbxContent'))
      .map((content) => content.getElementsByTagNameNS(WORD_NS, 't').item(0)?.textContent))
      .toEqual(['Напис у рамці', 'Напис у рамці']);
  });

  it('mirrors a text box edit into mc:Fallback', () => {
    const xml = compiled(buildDocx(textBoxParagraph), layout({
      fields: [field], marks: [{ at: { paragraph: 1, start: 0, end: 13 }, target: { field: 'f1' } }],
    }));
    const contents = Array.from(xml.getElementsByTagNameNS(WORD_NS, 'txbxContent'));
    expect(contents).toHaveLength(2);
    expect(contents.map((content) => content.getElementsByTagNameNS(WORD_NS, 't').item(0)?.textContent)).toEqual(['{f1}', '{f1}']);
  });

  it('mirrors the edited later mc:Choice into mc:Fallback', () => {
    const box = (value: string) => `<w:txbxContent><w:p><w:r><w:t>${value}</w:t></w:r></w:p></w:txbxContent>`;
    const body = `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="first"><wps:wsp><wps:txbx>${box('Перший')}</wps:txbx></wps:wsp></mc:Choice><mc:Choice Requires="second"><wps:wsp><wps:txbx>${box('Другий')}</wps:txbx></wps:wsp></mc:Choice><mc:Fallback><v:shape><v:textbox>${box('Запасний')}</v:textbox></v:shape></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
    const xml = compiled(buildDocx(body), layout({
      fields: [field], marks: [{ at: { paragraph: 2, start: 0, end: 6 }, target: { field: 'f1' } }],
    }));
    expect(Array.from(xml.getElementsByTagNameNS(WORD_NS, 'txbxContent'))
      .map((content) => content.getElementsByTagNameNS(WORD_NS, 't').item(0)?.textContent))
      .toEqual(['Перший', '{f1}', '{f1}']);
  });

  it('preserves a text box fallback when the choice was not edited', () => {
    const body = textBoxParagraph.replace('Напис у рамці</w:t></w:r></w:p></w:txbxContent></v:textbox>', 'Старий напис</w:t></w:r></w:p></w:txbxContent></v:textbox>');
    const xml = compiled(buildDocx(body), layout({}));
    const contents = Array.from(xml.getElementsByTagNameNS(WORD_NS, 'txbxContent'));
    expect(contents.map((content) => content.getElementsByTagNameNS(WORD_NS, 't').item(0)?.textContent)).toEqual(['Напис у рамці', 'Старий напис']);
  });

  it('leaves the source bytes untouched', () => {
    const source = buildDocx(splitRunsParagraph);
    const original = Buffer.from(source);
    compiled(source, layout({ fields: [field], marks: [{ at: { paragraph: 0, start: 19, end: 49 }, target: { field: 'f1' } }] }));
    expect(source.equals(original)).toBe(true);
  });

  it('returns a typed failure for unreadable source bytes', () => {
    expect(compileTemplate(Buffer.from('bad zip'), layout({}))).toMatchObject({ ok: false, error: { code: 'TEMPLATE_COMPILE_FAILED' } });
  });
});
