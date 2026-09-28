import { describe, expect, it } from 'vitest';
import PizZip from 'pizzip';
import { indexSelectableTexts, listParagraphs, loadDocument, ownTexts, paragraphText, WORD_NS } from '../../src/infrastructure/docx/ooxml-document';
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

  it('omits nested complex field results and keeps surrounding offsets contiguous', () => {
    const body = '<w:p><w:r><w:t>До </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> DATE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>01.01.2000</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:t>вкладене</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t>ще результат</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t> після</w:t></w:r></w:p>';
    const result = readMarkingView(buildDocx(body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.view.blocks[0]).toMatchObject({
      kind: 'PARAGRAPH', paragraph: 0,
      segments: [{ offset: 0, text: 'До ' }, { offset: 3, text: ' після' }],
    });
    expect(result.value.structure.paragraphs[0].textLength).toBe(9);
  });

  it('keeps a complex field hidden across paragraph boundaries', () => {
    const body = '<w:p><w:r><w:t>А</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r></w:p><w:p><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t>Б</w:t></w:r></w:p>';
    const result = readMarkingView(buildDocx(body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.view.blocks).toMatchObject([
      { kind: 'PARAGRAPH', paragraph: 0, segments: [{ offset: 0, text: 'А' }] },
      { kind: 'PARAGRAPH', paragraph: 1, segments: [{ offset: 0, text: 'Б' }] },
    ]);
    expect(result.value.structure.paragraphs.map((paragraph) => paragraph.textLength)).toEqual([1, 1]);
  });

  it('indexes a long document once and rebuilds selectable text after XML edits', () => {
    const body = Array.from({ length: 400 }, (_, number) => {
      const begin = number === 100 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' : '';
      const end = number === 250 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : '';
      return `<w:p>${begin}<w:r><w:t>N${number}</w:t></w:r>${end}</w:p>`;
    }).join('');
    const { xml } = loadDocument(buildDocx(body));
    const paragraphs = listParagraphs(xml);
    const index = indexSelectableTexts(xml);

    expect(paragraphs).toHaveLength(400);
    expect(paragraphText(paragraphs[99], index)).toBe('N99');
    expect(ownTexts(paragraphs[100], index)).toEqual([]);
    expect(paragraphText(paragraphs[249], index)).toBe('');
    expect(paragraphText(paragraphs[250], index)).toBe('');
    expect(paragraphText(paragraphs[251], index)).toBe('N251');
    expect(paragraphText(paragraphs[399], index)).toBe('N399');
    const marking = readMarkingView(buildDocx(body));
    expect(marking.ok).toBe(true);
    if (!marking.ok) return;
    expect(marking.value.structure.paragraphs[249].textLength).toBe(0);
    expect(marking.value.view.blocks[251]).toMatchObject({ kind: 'PARAGRAPH', paragraph: 251, segments: [{ offset: 0, text: 'N251' }] });

    const run = xml.createElementNS(WORD_NS, 'w:r');
    const text = xml.createElementNS(WORD_NS, 'w:t');
    text.appendChild(xml.createTextNode('+'));
    run.appendChild(text);
    paragraphs[399].appendChild(run);
    expect(paragraphText(paragraphs[399], index)).toBe('N399');
    expect(paragraphText(paragraphs[399], indexSelectableTexts(xml))).toBe('N399+');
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
