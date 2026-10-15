import { describe, expect, it } from 'vitest';
import { buildLabelSheetHtml } from '../../src/infrastructure/labels/label-sheet-html';
import { labelsPerSheet, type LabelLayout } from '../../src/shared/labels/contract';

const label = (suffix: string) => ({
  svg: '<svg></svg>',
  captionNumber: `N-${suffix}`,
  captionName: `Назва ${suffix}`,
});

const many = (count: number) => Array.from({ length: count }, (_, index) => label(String(index)));

function build(layout: LabelLayout, count: number, startCell = 1): string {
  return buildLabelSheetHtml({ layout, startCell, labels: many(count) });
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

  it('leaves the cells before the start cell empty and shifts the labels', () => {
    const html = build('STANDARD', 2, 4);
    expect(html.split('<div class="label"></div>').length - 1).toBe(3);
    expect(html.split('class="text"').length - 1).toBe(2);
  });

  it('moves labels that no longer fit the first sheet to a second one', () => {
    expect(pages(build('STANDARD', 2, 14))).toBe(2);
    expect(pages(build('STANDARD', 1, 14))).toBe(1);
  });

  it('draws no cut lines over rows that precede the first label', () => {
    // Start at cell 3 = row 2 of 2 columns: rows 0 and 1 stay unmarked, 1 row is cut.
    const html = build('STANDARD', 1, 5);
    expect(cutLines(html)).toBe(7);
    expect(html).not.toContain('top:22.5mm;width:210mm');
  });

  it('puts the text zone before the QR in each strip', () => {
    const html = build('STANDARD', 1);
    expect(html.indexOf('class="text"')).toBeLessThan(html.indexOf('class="qr"'));
  });

  it('escapes captions', () => {
    const html = buildLabelSheetHtml({
      layout: 'STANDARD',
      startCell: 1,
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
