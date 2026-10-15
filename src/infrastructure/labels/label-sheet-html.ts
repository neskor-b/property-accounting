/**
 * The printable page for a label sheet: A4 sections, each a CSS grid of equal cells holding a
 * code and a two-line caption. Nothing here is interactive — the page is printed once and
 * discarded — so a strict content security policy forbids scripts and remote loads.
 */
import type { LabelGrid } from '../../shared/labels/contract';

export type PrintableLabel = {
  readonly svg: string;
  readonly captionNumber: string;
  readonly captionName: string;
};

const gridSizes: Readonly<Record<LabelGrid, { readonly columns: number; readonly rows: number }>> =
  {
    '3x8': { columns: 3, rows: 8 },
    '2x5': { columns: 2, rows: 5 },
    '4x12': { columns: 4, rows: 12 },
  };

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function labelHtml(label: PrintableLabel): string {
  return (
    '<div class="label">' +
    `<div class="code">${label.svg}</div>` +
    `<div class="number">${escapeHtml(label.captionNumber)}</div>` +
    `<div class="name">${escapeHtml(label.captionName)}</div>` +
    '</div>'
  );
}

export function buildLabelSheetHtml(input: {
  readonly grid: LabelGrid;
  readonly labels: readonly PrintableLabel[];
}): string {
  const { columns, rows } = gridSizes[input.grid];
  const perPage = columns * rows;
  const pages: string[] = [];
  for (let start = 0; start < input.labels.length; start += perPage) {
    const cells = input.labels
      .slice(start, start + perPage)
      .map(labelHtml)
      .join('');
    pages.push(`<section class="page">${cells}</section>`);
  }
  return `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
@page { size: A4; margin: 0; }
html, body { margin: 0; padding: 0; font-family: sans-serif; }
.page {
  width: 210mm; height: 297mm; box-sizing: border-box; break-after: page;
  display: grid;
  grid-template-columns: repeat(${columns}, 1fr);
  grid-template-rows: repeat(${rows}, 1fr);
}
.page:last-child { break-after: auto; }
.label {
  box-sizing: border-box; padding: 2mm; overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  text-align: center; border: 0.1mm dashed #bbb;
}
.code { flex: 1 1 auto; min-height: 0; width: 100%; display: flex; justify-content: center; }
.code svg { max-width: 100%; max-height: 100%; }
.number { font-size: 8pt; font-weight: bold; }
.name {
  font-size: 7pt; max-width: 100%;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}
