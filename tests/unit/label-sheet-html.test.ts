import { describe, expect, it } from 'vitest';
import { buildLabelSheetHtml } from '../../src/infrastructure/labels/label-sheet-html';

const label = (suffix: string) => ({
  svg: '<svg></svg>',
  captionNumber: `N-${suffix}`,
  captionName: `Назва ${suffix}`,
});

function pages(html: string): number {
  return html.split('<section class="page"').length - 1;
}

describe('buildLabelSheetHtml', () => {
  it('puts 24 labels of a 3×8 grid on a page and starts the next page after that', () => {
    const labels = Array.from({ length: 25 }, (_, index) => label(String(index)));
    expect(pages(buildLabelSheetHtml({ grid: '3x8', labels }))).toBe(2);
    expect(pages(buildLabelSheetHtml({ grid: '3x8', labels: labels.slice(0, 24) }))).toBe(1);
  });

  it('uses the page capacity of each grid', () => {
    const labels = Array.from({ length: 11 }, (_, index) => label(String(index)));
    expect(pages(buildLabelSheetHtml({ grid: '2x5', labels }))).toBe(2);
    expect(pages(buildLabelSheetHtml({ grid: '4x12', labels }))).toBe(1);
  });

  it('sets the columns and rows of the grid in CSS', () => {
    const html = buildLabelSheetHtml({ grid: '2x5', labels: [label('1')] });
    expect(html).toContain('grid-template-columns: repeat(2, 1fr)');
    expect(html).toContain('grid-template-rows: repeat(5, 1fr)');
  });

  it('escapes captions', () => {
    const html = buildLabelSheetHtml({
      grid: '3x8',
      labels: [{ svg: '<svg></svg>', captionNumber: 'A&B', captionName: '<b>"x"</b>' }],
    });
    expect(html).toContain('A&amp;B');
    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('forbids scripts and remote loads', () => {
    const html = buildLabelSheetHtml({ grid: '3x8', labels: [label('1')] });
    expect(html).toContain("default-src 'none'");
  });
});
