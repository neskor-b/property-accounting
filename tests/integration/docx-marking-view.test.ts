import { describe, expect, it } from 'vitest';
import PizZip from 'pizzip';
import { readMarkingView } from '../../src/infrastructure/docx/ooxml-marking-view';
import { buildDocx, emptyNumberedParagraph, splitRunsParagraph, textBoxParagraph, twoRowHeaderTable } from '../support/docx-fixture';

describe('DOCX marking view', () => {
  it('addresses split runs so offsets rebuild the paragraph text', () => {
    const result = readMarkingView(buildDocx(splitRunsParagraph));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const paragraph = result.value.view.blocks[0];
    expect(paragraph.kind).toBe('PARAGRAPH');
    if (paragraph.kind !== 'PARAGRAPH') return;
    expect(paragraph.segments.map((segment) => segment.text).join('')).toBe('Прошу передати від Москаленка Євгенія Васильовича');
    expect(paragraph.segments[1]).toMatchObject({ offset: 10, bold: true });
    expect(result.value.structure.paragraphs[0]).toEqual({ textLength: 49, location: { kind: 'BODY' } });
  });

  it('shows a text box once and numbers its paragraph', () => {
    const result = readMarkingView(buildDocx(textBoxParagraph));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.structure.paragraphs).toEqual([
      { textLength: 0, location: { kind: 'BODY' } },
      { textLength: 13, location: { kind: 'TEXT_BOX' } },
    ]);
    const anchor = result.value.view.blocks[0];
    expect(anchor.kind).toBe('PARAGRAPH');
    if (anchor.kind !== 'PARAGRAPH') return;
    expect(anchor.textBoxes).toHaveLength(1);
    expect(anchor.textBoxes[0]).toHaveLength(1);
    expect(anchor.textBoxes[0][0]).toMatchObject({ kind: 'PARAGRAPH', paragraph: 1 });
  });

  it('maps table cells to paragraph numbers', () => {
    const result = readMarkingView(buildDocx(twoRowHeaderTable));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.structure.tables[0].rows[3].cells[0].paragraphs).toEqual([9, 10]);
    const table = result.value.view.blocks[0];
    expect(table.kind).toBe('TABLE');
    if (table.kind !== 'TABLE') return;
    expect(table.rows[3].cells[0].blocks).toMatchObject([
      { kind: 'PARAGRAPH', paragraph: 9 },
      { kind: 'PARAGRAPH', paragraph: 10 },
    ]);
  });

  it('marks a numbered empty paragraph', () => {
    const result = readMarkingView(buildDocx(emptyNumberedParagraph));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.view.blocks[0]).toMatchObject({ kind: 'PARAGRAPH', numbered: true, segments: [] });
  });

  it('honors underline off while showing the other run formatting', () => {
    const body = '<w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:i/><w:u w:val="none"/></w:rPr><w:t>Текст</w:t></w:r></w:p>';
    const result = readMarkingView(buildDocx(body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.view.blocks[0]).toMatchObject({ kind: 'PARAGRAPH', align: 'right', segments: [{ italic: true, underline: false }] });
  });

  it('reports headers and footers as a notice', () => {
    const zip = new PizZip(buildDocx('<w:p/>'));
    zip.file('word/header1.xml', '<w:hdr/>');
    const result = readMarkingView(zip.generate({ type: 'nodebuffer' }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.view.notices).toContain('Колонтитули й зноски не розмічаються');
  });

  it('omits Word fields and content controls from markable text', () => {
    const body = '<w:p><w:r><w:t>Так </w:t></w:r><w:fldSimple w:instr="DATE"><w:r><w:t>01.01.2000</w:t></w:r></w:fldSimple><w:sdt><w:sdtContent><w:r><w:t>приховано</w:t></w:r></w:sdtContent></w:sdt><w:r><w:t>далі</w:t></w:r></w:p><w:sdt><w:sdtContent><w:p><w:r><w:t>Окремий вміст</w:t></w:r></w:p></w:sdtContent></w:sdt><w:p><w:r><w:t>Після</w:t></w:r></w:p>';
    const result = readMarkingView(buildDocx(body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.structure.paragraphs).toEqual([
      { textLength: 8, location: { kind: 'BODY' } },
      { textLength: 0, location: { kind: 'BODY' } },
      { textLength: 5, location: { kind: 'BODY' } },
    ]);
    expect(result.value.view.blocks[0]).toMatchObject({ kind: 'PARAGRAPH', segments: [{ text: 'Так ' }, { text: 'далі' }] });
    expect(result.value.view.blocks[1]).toMatchObject({ kind: 'PARAGRAPH', paragraph: 2 });
  });

  it('rejects bytes that are not a zip', () => {
    expect(readMarkingView(Buffer.from('not a zip'))).toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_UNREADABLE' } });
  });

  it('rejects a zip without word/document.xml', () => {
    const zip = new PizZip();
    zip.file('unrelated.txt', 'hello');
    expect(readMarkingView(zip.generate({ type: 'nodebuffer' }))).toMatchObject({ ok: false, error: { code: 'TEMPLATE_SOURCE_UNREADABLE' } });
  });
});
