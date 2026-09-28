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

function excluded(node: Node): boolean {
  return hasAncestor(node, MARKUP_NS, 'Fallback')
    || hasAncestor(node, WORD_NS, 'sdt')
    || hasAncestor(node, WORD_NS, 'fldSimple');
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

// These are the paragraph's selectable text nodes, shared by the view and compiler.
// Field results use ordinary w:t nodes, so their begin/end state must follow document order.
export function ownTexts(paragraph: Element): Element[] {
  const texts: Element[] = [];
  let fieldDepth = 0;
  let foundParagraph = false;

  const visit = (node: Element, currentParagraph: Element | undefined): boolean => {
    if ((node.namespaceURI === MARKUP_NS && node.localName === 'Fallback')
      || (node.namespaceURI === WORD_NS && (node.localName === 'sdt' || node.localName === 'fldSimple'))) return false;
    const owner = node.namespaceURI === WORD_NS && node.localName === 'p' ? node : currentParagraph;
    if (node === paragraph) foundParagraph = true;
    if (node.namespaceURI === WORD_NS && node.localName === 'fldChar') {
      const kind = node.getAttributeNS(WORD_NS, 'fldCharType');
      if (kind === 'begin') fieldDepth += 1;
      if (kind === 'end') fieldDepth = Math.max(0, fieldDepth - 1);
    } else if (node.namespaceURI === WORD_NS && node.localName === 't' && owner === paragraph && fieldDepth === 0) {
      texts.push(node);
    }
    for (const child of elementChildren(node)) {
      if (visit(child, owner)) return true;
    }
    return node === paragraph;
  };

  const root = paragraph.ownerDocument?.documentElement;
  if (root) visit(root, undefined);
  if (!foundParagraph && !excluded(paragraph)) visit(paragraph, undefined);
  return texts;
}

export function paragraphText(paragraph: Element): string {
  return ownTexts(paragraph).map((text) => text.textContent ?? '').join('');
}
