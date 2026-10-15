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

function cutLines(html: string): number {
  return html.split('<i class="cut"').length - 1;
}

describe('buildLabelSheetHtml', () => {
  it('puts 14 strips on a page and starts the next page after that', () => {
    const labels = Array.from({ length: 15 }, (_, index) => label(String(index)));
    expect(pages(buildLabelSheetHtml({ labels }))).toBe(2);
    expect(pages(buildLabelSheetHtml({ labels: labels.slice(0, 14) }))).toBe(1);
  });

  it('lays the strips out in two columns of 90 mm, 36 mm high', () => {
    const html = buildLabelSheetHtml({ labels: [label('1')] });
    expect(html).toContain('grid-template-columns: repeat(2, 90mm)');
    expect(html).toContain('grid-auto-rows: 36mm');
  });

  it('draws full-length cut lines only over the rows in use', () => {
    // 1 row: 2 horizontal borders + 2 columns × (border + QR edge) + closing border = 7.
    expect(cutLines(buildLabelSheetHtml({ labels: [label('1')] }))).toBe(7);
    // 7 rows: 8 horizontal borders + the same 5 vertical lines.
    const full = Array.from({ length: 14 }, (_, index) => label(String(index)));
    expect(cutLines(buildLabelSheetHtml({ labels: full }))).toBe(13);
  });

  it('puts the text zone before the QR in each strip', () => {
    const html = buildLabelSheetHtml({ labels: [label('1')] });
    expect(html.indexOf('class="text"')).toBeLessThan(html.indexOf('class="qr"'));
  });

  it('escapes captions', () => {
    const html = buildLabelSheetHtml({
      labels: [{ svg: '<svg></svg>', captionNumber: 'A&B', captionName: '<b>"x"</b>' }],
    });
    expect(html).toContain('A&amp;B');
    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('forbids scripts and remote loads', () => {
    const html = buildLabelSheetHtml({ labels: [label('1')] });
    expect(html).toContain("default-src 'none'");
  });
});
