import { XMLSerializer, type Document, type Element, type Node } from '@xmldom/xmldom';
import { err, ok, type Result } from '../../domain/result';
import type { FieldMark, TemplateLayout } from '../../domain/document-templates';
import type { TemplateCompileError } from '../../application/ports/docx-template-engine';
import {
  elementChildren, hasAncestor, indexSelectableTexts, isElement, listParagraphs,
  loadDocument, MARKUP_NS, ownTexts, WORD_NS, type SelectableTextIndex,
} from './ooxml-document';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';

function children(parent: Node, localName: string): Element[] {
  return elementChildren(parent).filter((child) => isElement(child, WORD_NS, localName));
}

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Invalid template address');
  return value;
}

function wordElement(xml: Document, localName: string): Element {
  return xml.createElementNS(WORD_NS, `w:${localName}`);
}

function setText(text: Element, value: string): void {
  text.textContent = value;
  text.setAttributeNS(XML_NS, 'xml:space', 'preserve');
}

function addRun(paragraph: Element, value: string): Element {
  const xml = required(paragraph.ownerDocument);
  const run = wordElement(xml, 'r');
  const paragraphRunProperties = children(children(paragraph, 'pPr')[0] ?? paragraph, 'rPr')[0];
  if (paragraphRunProperties) run.appendChild(paragraphRunProperties.cloneNode(true));
  const text = wordElement(xml, 't');
  setText(text, value);
  run.appendChild(text);
  paragraph.appendChild(run);
  return text;
}

function replaceRange(paragraph: Element, index: SelectableTextIndex, originalLengths: ReadonlyMap<Element, number>, start: number, end: number, label: string): void {
  const texts = ownTexts(paragraph, index);
  const total = texts.reduce((length, text) => length + required(originalLengths.get(text)), 0);
  if (start < 0 || end > total || start > end) throw new Error('Invalid text range');
  if (start === end) {
    if (start !== 0 || total !== 0) {
      throw new Error('Only an empty selectable paragraph accepts an empty range');
    }
    addRun(paragraph, label);
    return;
  }
  let position = 0;
  let inserted = false;
  for (const text of texts) {
    const originalLength = required(originalLengths.get(text));
    const textStart = position;
    const textEnd = position + originalLength;
    position = textEnd;
    if (textEnd <= start || textStart >= end) continue;
    const current = text.textContent ?? '';
    const cutStart = Math.max(0, start - textStart);
    const cutEnd = Math.min(originalLength, end - textStart);
    setText(text, current.slice(0, cutStart) + (inserted ? '' : label) + current.slice(cutEnd));
    inserted = true;
  }
  if (!inserted) throw new Error('Text range has no selectable text');
}

function markerText(mark: FieldMark): string {
  return 'field' in mark.target ? `{${mark.target.field}}` : `{${mark.target.column}}`;
}

function cellOf(paragraph: Element): Element {
  for (let parent = paragraph.parentNode; parent; parent = parent.parentNode) {
    if (isElement(parent, WORD_NS, 'tc')) return parent;
  }
  throw new Error('Column mark outside a table cell');
}

function applyMarks(layout: TemplateLayout, paragraphs: readonly Element[], index: SelectableTextIndex, originalLengths: ReadonlyMap<Element, number>): void {
  const grouped = new Map<Element, FieldMark[]>();
  for (const mark of layout.marks) {
    const paragraph = required(paragraphs[mark.at.paragraph]);
    grouped.set(paragraph, [...(grouped.get(paragraph) ?? []), mark]);
  }
  for (const [paragraph, marks] of grouped) {
    marks.sort((left, right) => right.at.start - left.at.start);
    for (const mark of marks) {
      if ('field' in mark.target) {
        replaceRange(paragraph, index, originalLengths, mark.at.start, mark.at.end, markerText(mark));
        continue;
      }
      const columnTarget = mark.target;
      if (layout.repeats.some((repeat) => repeat.kind === 'PARAGRAPHS' && repeat.list === columnTarget.list
        && mark.at.paragraph >= repeat.firstParagraph && mark.at.paragraph <= repeat.lastParagraph)) {
        replaceRange(paragraph, index, originalLengths, mark.at.start, mark.at.end, markerText(mark));
        continue;
      }
      const cell = cellOf(paragraph);
      const cellParagraphs = children(cell, 'p');
      const first = required(cellParagraphs[0]);
      replaceRange(first, index, originalLengths, 0, ownTexts(first, index).reduce((length, text) => length + required(originalLengths.get(text)), 0), markerText(mark));
      for (const extra of cellParagraphs.slice(1)) cell.removeChild(extra);
    }
  }
}

function firstOrLastText(paragraph: Element, xml: Document): Element {
  const texts = ownTexts(paragraph, indexSelectableTexts(xml));
  return texts[0] ?? addRun(paragraph, '');
}

function wrapTableRow(row: Element, list: string, xml: Document): void {
  const cells = children(row, 'tc');
  const firstParagraph = required(children(required(cells[0]), 'p')[0]);
  const lastParagraph = required(children(required(cells[cells.length - 1]), 'p').at(-1));
  const first = firstOrLastText(firstParagraph, xml);
  setText(first, `{-w:tr ${list}}${first.textContent ?? ''}`);
  const lastTexts = ownTexts(lastParagraph, indexSelectableTexts(xml));
  const last = lastTexts.at(-1) ?? addRun(lastParagraph, '');
  setText(last, `${last.textContent ?? ''}{/${list}}`);
}

function markerParagraph(source: Element, label: string): Element {
  const xml = required(source.ownerDocument);
  const paragraph = wordElement(xml, 'p');
  const originalProperties = children(source, 'pPr')[0];
  if (originalProperties) {
    const properties = originalProperties.cloneNode(true) as Element;
    for (const numbering of children(properties, 'numPr')) properties.removeChild(numbering);
    paragraph.appendChild(properties);
  }
  addRun(paragraph, label);
  return paragraph;
}

function choiceTextBox(node: Node): Element | undefined {
  let box: Element | undefined;
  for (let parent: Node | null = node; parent; parent = parent.parentNode) {
    if (!box && isElement(parent, WORD_NS, 'txbxContent')) box = parent;
    if (isElement(parent, MARKUP_NS, 'Choice')) return box;
  }
  return undefined;
}

function mirrorTextBoxes(changedBoxes: ReadonlySet<Element>): void {
  for (const box of changedBoxes) {
    let parent: Node | null = box.parentNode;
    while (parent && !isElement(parent, MARKUP_NS, 'Choice')) parent = parent.parentNode;
    const choice = parent;
    const alternative = choice?.parentNode;
    if (!choice || !alternative || !isElement(alternative, MARKUP_NS, 'AlternateContent')) continue;
    const fallback = elementChildren(alternative).find((child) => isElement(child, MARKUP_NS, 'Fallback'));
    if (!fallback) continue;
    const choiceContents = Array.from(choice.getElementsByTagNameNS(WORD_NS, 'txbxContent'));
    const fallbackContents = Array.from(fallback.getElementsByTagNameNS(WORD_NS, 'txbxContent'));
    const old = fallbackContents[choiceContents.indexOf(box)];
    if (old) old.parentNode?.replaceChild(box.cloneNode(true), old);
  }
}

export function compileTemplate(bytes: Uint8Array, layout: TemplateLayout): Result<Uint8Array, TemplateCompileError> {
  try {
    const { zip, xml } = loadDocument(Uint8Array.from(bytes));
    const paragraphs = listParagraphs(xml);
    const index = indexSelectableTexts(xml);
    const originalLengths = new Map<Element, number>([...index.values()].flatMap((texts) => texts.map((text) => [text, (text.textContent ?? '').length])));
    const tables = Array.from(xml.getElementsByTagNameNS(WORD_NS, 'tbl'))
      .filter((table) => !hasAncestor(table, MARKUP_NS, 'Fallback'));
    const rows = tables.map((table) => children(table, 'tr'));
    const changedBoxes = new Set<Element>();
    const noteChange = (node: Node): void => {
      const box = choiceTextBox(node);
      if (box) changedBoxes.add(box);
    };

    for (const mark of layout.marks) noteChange(required(paragraphs[mark.at.paragraph]));

    applyMarks(layout, paragraphs, index, originalLengths);

    for (const repeat of layout.repeats) {
      if (repeat.kind === 'TABLE_ROW') {
        const row = required(rows[repeat.table]?.[repeat.row]);
        noteChange(row);
        wrapTableRow(row, repeat.list, xml);
      } else {
        const first = required(paragraphs[repeat.firstParagraph]);
        const last = required(paragraphs[repeat.lastParagraph]);
        noteChange(first);
        noteChange(last);
        required(first.parentNode).insertBefore(markerParagraph(first, `{#${repeat.list}}`), first);
        required(last.parentNode).insertBefore(markerParagraph(last, `{/${repeat.list}}`), last.nextSibling);
      }
    }

    for (const repeat of layout.repeats) {
      if (repeat.kind === 'TABLE_ROW') {
        for (const rowNumber of repeat.removeRows) {
          const row = required(rows[repeat.table]?.[rowNumber]);
          noteChange(row);
          required(row.parentNode).removeChild(row);
        }
      } else {
        for (const paragraphNumber of repeat.removeParagraphs) {
          const paragraph = required(paragraphs[paragraphNumber]);
          noteChange(paragraph);
          required(paragraph.parentNode).removeChild(paragraph);
        }
      }
    }

    mirrorTextBoxes(changedBoxes);
    zip.file('word/document.xml', new XMLSerializer().serializeToString(xml));
    return ok(zip.generate({ type: 'uint8array' }));
  } catch {
    return err({ code: 'TEMPLATE_COMPILE_FAILED', message: 'Не вдалося скомпілювати шаблон DOCX' });
  }
}
