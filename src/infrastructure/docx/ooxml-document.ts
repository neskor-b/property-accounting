import { DOMParser, type Document, type Element, type Node } from '@xmldom/xmldom';
import PizZip from 'pizzip';

export const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const MARKUP_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

export type LoadedDocument = { zip: PizZip; xml: Document };

export function isElement(node: Node, namespace: string, localName: string): node is Element {
  return node.nodeType === 1 && (node as Element).namespaceURI === namespace && (node as Element).localName === localName;
}

export function elementChildren(node: Node): Element[] {
  const children: Element[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) children.push(child as Element);
  }
  return children;
}

export function hasAncestor(node: Node, namespace: string, localName: string): boolean {
  for (let parent = node.parentNode; parent; parent = parent.parentNode) {
    if (isElement(parent, namespace, localName)) return true;
  }
  return false;
}

export function loadDocument(bytes: Uint8Array): LoadedDocument {
  const zip = new PizZip(bytes);
  const source = zip.file('word/document.xml')?.asText();
  if (!source) throw new Error('Missing word/document.xml');
  let malformed = false;
  const xml = new DOMParser({ onError: (level) => { if (level !== 'warning') malformed = true; } }).parseFromString(source, 'application/xml');
  if (malformed || !xml.documentElement || !isElement(xml.documentElement, WORD_NS, 'document')) throw new Error('Invalid word/document.xml');
  return { zip, xml };
}

export function listParagraphs(doc: Document): Element[] {
  return Array.from(doc.getElementsByTagNameNS(WORD_NS, 'p')).filter((paragraph) => !hasAncestor(paragraph, MARKUP_NS, 'Fallback'));
}

export type SelectableTextIndex = ReadonlyMap<Element, readonly Element[]>;

// Build a snapshot for one read pass. Rebuild it after structural XML edits.
export function indexSelectableTexts(doc: Document): SelectableTextIndex {
  const byParagraph = new Map<Element, Element[]>();
  let fieldDepth = 0;

  const visit = (node: Element, currentParagraph: Element | undefined, hidden: boolean): void => {
    const isHidden = hidden || (node.namespaceURI === MARKUP_NS && node.localName === 'Fallback')
      || (node.namespaceURI === WORD_NS && (node.localName === 'sdt' || node.localName === 'fldSimple'));
    const owner = node.namespaceURI === WORD_NS && node.localName === 'p' ? node : currentParagraph;
    if (owner === node) byParagraph.set(node, []);
    if (!isHidden && node.namespaceURI === WORD_NS && node.localName === 'fldChar') {
      const kind = node.getAttributeNS(WORD_NS, 'fldCharType');
      if (kind === 'begin') fieldDepth += 1;
      if (kind === 'end') fieldDepth = Math.max(0, fieldDepth - 1);
    } else if (!isHidden && node.namespaceURI === WORD_NS && node.localName === 't' && owner && fieldDepth === 0) {
      byParagraph.get(owner)?.push(node);
    }
    for (const child of elementChildren(node)) visit(child, owner, isHidden);
  };

  if (doc.documentElement) visit(doc.documentElement, undefined, false);
  return byParagraph;
}

// The index contains only the paragraph's selectable w:t nodes. It excludes
// fallback, content controls, simple fields, and complex field results.
export function ownTexts(paragraph: Element, index: SelectableTextIndex): readonly Element[] {
  const texts = index.get(paragraph);
  if (!texts) throw new Error('Paragraph is outside the text index; rebuild after XML edits');
  return texts;
}

export function paragraphText(paragraph: Element, index: SelectableTextIndex): string {
  return ownTexts(paragraph, index).map((text) => text.textContent ?? '').join('');
}
