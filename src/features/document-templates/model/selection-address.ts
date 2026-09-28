import type { TemplateMarkingBlockDto, TemplateMarkingViewDto } from '../../../shared/contracts';
import { addressesOverlap, type TextAddress } from './layout-draft';

export type SelectionAddressResult =
  | { ok: true; at: TextAddress }
  | { ok: false; reason: 'MULTIPLE_PARAGRAPHS' | 'OVERLAPS_MARK' | 'EMPTY' };

function paragraphRoot(node: Node): HTMLElement | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
  return element?.closest<HTMLElement>('[data-paragraph-root]') ?? null;
}

function offsetInParagraph(root: HTMLElement, container: Node, offset: number): number {
  const element = container.nodeType === Node.ELEMENT_NODE ? container as Element : container.parentElement;
  const segment = element?.closest<HTMLElement>('[data-paragraph][data-offset]');
  if (segment && root.contains(segment)) {
    const segmentRange = document.createRange();
    segmentRange.selectNodeContents(segment);
    segmentRange.setEnd(container, offset);
    return Number(segment.dataset.offset) + segmentRange.toString().length;
  }
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(container, offset);
  return range.toString().length;
}

export function selectionToAddress(selection: Selection): SelectionAddressResult {
  if (selection.rangeCount === 0 || selection.isCollapsed) return { ok: false, reason: 'EMPTY' };
  const range = selection.getRangeAt(0);
  const startRoot = paragraphRoot(range.startContainer);
  const endRoot = paragraphRoot(range.endContainer);
  if (!startRoot || !endRoot || startRoot !== endRoot) return { ok: false, reason: 'MULTIPLE_PARAGRAPHS' };
  const paragraph = Number(startRoot.dataset.paragraphRoot);
  if (!Number.isSafeInteger(paragraph)) return { ok: false, reason: 'EMPTY' };
  const start = offsetInParagraph(startRoot, range.startContainer, range.startOffset);
  const end = offsetInParagraph(startRoot, range.endContainer, range.endOffset);
  if (start === end) return { ok: false, reason: 'EMPTY' };
  const at = { paragraph, start, end };
  const marked = startRoot.querySelectorAll<HTMLElement>('[data-mark-start][data-mark-end]');
  for (const span of marked) {
    if (addressesOverlap(at, {
      paragraph,
      start: Number(span.dataset.markStart),
      end: Number(span.dataset.markEnd),
    })) return { ok: false, reason: 'OVERLAPS_MARK' };
  }
  return { ok: true, at };
}

function collectParagraphs(blocks: readonly TemplateMarkingBlockDto[], paragraphs: Map<number, string>): void {
  for (const block of blocks) {
    if (block.kind === 'TABLE') {
      for (const row of block.rows) for (const cell of row.cells) collectParagraphs(cell.blocks, paragraphs);
    } else {
      paragraphs.set(block.paragraph, block.segments.map((segment) => segment.text).join(''));
      for (const textBox of block.textBoxes) collectParagraphs(textBox, paragraphs);
    }
  }
}

export function findSameText(view: TemplateMarkingViewDto, text: string, excluding: readonly TextAddress[]): TextAddress[] {
  if (!text) return [];
  const paragraphs = new Map<number, string>();
  collectParagraphs(view.blocks, paragraphs);
  const matches: TextAddress[] = [];
  for (const [paragraph, content] of paragraphs) {
    let from = 0;
    while (from <= content.length - text.length) {
      const start = content.indexOf(text, from);
      if (start < 0) break;
      const at = { paragraph, start, end: start + text.length };
      if (!excluding.some((address) => addressesOverlap(at, address))
        && !matches.some((address) => addressesOverlap(at, address))) matches.push(at);
      from = start + text.length;
    }
  }
  return matches;
}
