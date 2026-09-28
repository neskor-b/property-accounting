import { err, ok, type Result } from '../../domain/result';
import type { Element } from '@xmldom/xmldom';
import type { DocumentStructure, ParagraphLocation } from '../../domain/document-templates';
import { elementChildren, hasAncestor, indexSelectableTexts, isElement, listParagraphs, loadDocument, MARKUP_NS, ownTexts, paragraphText, WORD_NS, type SelectableTextIndex } from './ooxml-document';

type MarkingSegment = { offset: number; text: string; bold: boolean; italic: boolean; underline: boolean };
export type MarkingBlock =
  | { kind: 'PARAGRAPH'; paragraph: number; align: 'left' | 'center' | 'right' | 'justify'; numbered: boolean; segments: readonly MarkingSegment[]; textBoxes: readonly (readonly MarkingBlock[])[] }
  | { kind: 'TABLE'; table: number; rows: readonly { cells: readonly { blocks: readonly MarkingBlock[] }[] }[] };
export type MarkingViewDto = { blocks: readonly MarkingBlock[]; notices: readonly string[] };
type TemplateSourceError = { code: 'TEMPLATE_SOURCE_UNREADABLE'; message: string };

function directChild(parent: Element, localName: string): Element | undefined {
  return elementChildren(parent).find((child) => isElement(child, WORD_NS, localName));
}

function wordProperty(parent: Element | undefined, localName: string): Element | undefined {
  return parent && directChild(parent, localName);
}

function enabled(property: Element | undefined): boolean {
  if (!property) return false;
  const value = property.getAttributeNS(WORD_NS, 'val');
  return value !== '0' && value !== 'false' && value !== 'off' && value !== 'none';
}

function runProperties(text: Element): Element | undefined {
  for (let parent = text.parentNode; parent; parent = parent.parentNode) {
    if (isElement(parent, WORD_NS, 'r')) return directChild(parent, 'rPr');
    if (isElement(parent, WORD_NS, 'p')) return undefined;
  }
  return undefined;
}

function segments(paragraph: Element, index: SelectableTextIndex): MarkingSegment[] {
  let offset = 0;
  return ownTexts(paragraph, index).map((textNode) => {
    const text = textNode.textContent ?? '';
    const properties = runProperties(textNode);
    const segment = {
      offset, text,
      bold: enabled(wordProperty(properties, 'b')),
      italic: enabled(wordProperty(properties, 'i')),
      underline: enabled(wordProperty(properties, 'u')),
    };
    offset += text.length;
    return segment;
  });
}

function alignment(paragraph: Element): 'left' | 'center' | 'right' | 'justify' {
  const value = wordProperty(directChild(paragraph, 'pPr'), 'jc')?.getAttributeNS(WORD_NS, 'val');
  return value === 'center' || value === 'right' || value === 'justify' ? value : 'left';
}

function tableRows(table: Element): Element[] {
  return elementChildren(table).filter((child) => isElement(child, WORD_NS, 'tr'));
}

function rowCells(row: Element): Element[] {
  return elementChildren(row).filter((child) => isElement(child, WORD_NS, 'tc'));
}

function location(paragraph: Element, tables: readonly Element[]): ParagraphLocation {
  if (hasAncestor(paragraph, WORD_NS, 'txbxContent')) return { kind: 'TEXT_BOX' };
  for (let parent = paragraph.parentNode; parent; parent = parent.parentNode) {
    if (!isElement(parent, WORD_NS, 'tc')) continue;
    const row = parent.parentNode;
    const table = row?.parentNode;
    if (!row || !table || !isElement(row, WORD_NS, 'tr') || !isElement(table, WORD_NS, 'tbl')) break;
    const tableNumber = tables.indexOf(table);
    return { kind: 'TABLE_CELL', table: tableNumber, row: tableRows(table).indexOf(row), cell: rowCells(row).indexOf(parent) };
  }
  return { kind: 'BODY' };
}

function textBoxes(paragraph: Element, renderChildren: (parent: Element) => MarkingBlock[]): MarkingBlock[][] {
  return Array.from(paragraph.getElementsByTagNameNS(WORD_NS, 'txbxContent'))
    .filter((content) => !hasAncestor(content, MARKUP_NS, 'Fallback') && !hasAncestor(content, WORD_NS, 'sdt'))
    .filter((content) => {
      for (let parent = content.parentNode; parent; parent = parent.parentNode) {
        if (parent === paragraph) return true;
        if (isElement(parent, WORD_NS, 'p')) return false;
      }
      return false;
    })
    .map(renderChildren);
}

export function readMarkingView(bytes: Uint8Array): Result<{ view: MarkingViewDto; structure: DocumentStructure }, TemplateSourceError> {
  try {
    const { zip, xml } = loadDocument(bytes);
    const textIndex = indexSelectableTexts(xml);
    const body = xml.getElementsByTagNameNS(WORD_NS, 'body').item(0);
    if (!body) throw new Error('Missing document body');
    const paragraphs = listParagraphs(xml);
    const tables = Array.from(xml.getElementsByTagNameNS(WORD_NS, 'tbl')).filter((table) => !hasAncestor(table, MARKUP_NS, 'Fallback'));
    const numbers = new Map(paragraphs.map((paragraph, index) => [paragraph, index]));
    const places = paragraphs.map((paragraph) => location(paragraph, tables));

    const renderChildren = (parent: Element): MarkingBlock[] => elementChildren(parent).flatMap((child): MarkingBlock[] => {
      if (isElement(child, WORD_NS, 'p')) {
        const paragraph = numbers.get(child);
        if (paragraph === undefined) return [];
        return [{
          kind: 'PARAGRAPH', paragraph, align: alignment(child),
          numbered: Boolean(wordProperty(directChild(child, 'pPr'), 'numPr')),
          segments: segments(child, textIndex), textBoxes: textBoxes(child, renderChildren),
        }];
      }
      if (isElement(child, WORD_NS, 'tbl')) {
        return [{ kind: 'TABLE', table: tables.indexOf(child), rows: tableRows(child).map((row) => ({ cells: rowCells(row).map((cell) => ({ blocks: renderChildren(cell) })) })) }];
      }
      return [];
    });

    const structure: DocumentStructure = {
      paragraphs: paragraphs.map((paragraph, index) => ({ textLength: paragraphText(paragraph, textIndex).length, location: places[index] })),
      tables: tables.map((table, tableNumber) => ({
        rows: tableRows(table).map((row, rowNumber) => ({
          cells: rowCells(row).map((_, cellNumber) => ({
            paragraphs: places.flatMap((place, index) => place.kind === 'TABLE_CELL'
              && place.table === tableNumber && place.row === rowNumber && place.cell === cellNumber ? [index] : []),
          })),
        })),
      })),
    };
    const notices = zip.file(/word\/(header|footer|footnotes)\d*\.xml/).length > 0 ? ['Колонтитули й зноски не розмічаються'] : [];
    return ok({ view: { blocks: renderChildren(body), notices }, structure });
  } catch {
    return err({ code: 'TEMPLATE_SOURCE_UNREADABLE', message: 'Не вдалося прочитати файл шаблону DOCX' });
  }
}
