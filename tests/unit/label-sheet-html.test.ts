import { describe, expect, it } from 'vitest';
import { buildLabelSheetHtml } from '../../src/infrastructure/labels/label-sheet-html';
import { labelsPerSheet, type LabelLayout } from '../../src/shared/labels/contract';

const label = (suffix: string) => ({
  svg: '<svg></svg>',
  captionNumber: `N-${suffix}`,
  captionName: `Назва ${suffix}`,
});

const many = (count: number) => Array.from({ length: count }, (_, index) => label(String(index)));

function build(layout: LabelLayout, count: number): string {
  return buildLabelSheetHtml({ layout, labels: many(count) });
}

function pages(html: string): number {
  return html.split('<section class="page"').length - 1;
}

function cutLines(html: string): number {
  return html.split('<i class="cut"').length - 1;
}

describe('buildLabelSheetHtml', () => {
  it('fits 18, 14 and 5 strips on a page of each layout', () => {
    expect(labelsPerSheet('SMALL')).toBe(18);
    expect(labelsPerSheet('STANDARD')).toBe(14);
    expect(labelsPerSheet('LARGE')).toBe(5);
  });

  it('starts the next page after a full one, in every layout', () => {
    for (const layout of ['SMALL', 'STANDARD', 'LARGE'] as const) {
      const capacity = labelsPerSheet(layout);
      expect(pages(build(layout, capacity))).toBe(1);
      expect(pages(build(layout, capacity + 1))).toBe(2);
    }
  });

  it('lays the standard strips out in two columns of 90 × 36 mm', () => {
    const html = build('STANDARD', 1);
    expect(html).toContain('grid-template-columns: repeat(2, 90mm)');
    expect(html).toContain('grid-auto-rows: 36mm');
  });

  it('lays the large strips out in one 190 × 50 mm column', () => {
    const html = build('LARGE', 1);
    expect(html).toContain('grid-template-columns: repeat(1, 190mm)');
    expect(html).toContain('grid-auto-rows: 50mm');
  });

  it('draws full-length cut lines only over the rows in use', () => {
    // 1 row: 2 horizontal borders + 2 columns × (border + QR edge) + closing border = 7.
    expect(cutLines(build('STANDARD', 1))).toBe(7);
    // 7 rows: 8 horizontal borders + the same 5 vertical lines.
    expect(cutLines(build('STANDARD', 14))).toBe(13);
    // One column: 2 horizontal + (border + QR edge + closing border) = 5 for a single strip.
    expect(cutLines(build('LARGE', 1))).toBe(5);
  });

  it('puts the text zone before the QR in each strip', () => {
    const html = build('STANDARD', 1);
    expect(html.indexOf('class="text"')).toBeLessThan(html.indexOf('class="qr"'));
  });

  it('escapes captions', () => {
    const html = buildLabelSheetHtml({
      layout: 'STANDARD',
      labels: [{ svg: '<svg></svg>', captionNumber: 'A&B', captionName: '<b>"x"</b>' }],
    });
    expect(html).toContain('A&amp;B');
    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('forbids scripts and remote loads', () => {
    expect(build('STANDARD', 1)).toContain("default-src 'none'");
  });
});
