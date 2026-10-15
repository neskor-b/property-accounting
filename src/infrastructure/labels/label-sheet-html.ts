/**
 * The printable page for a label sheet: A4 sections of strips, each a text zone (number and name)
 * beside a square QR zone; the layout fixes their size and count. Cut lines are drawn across the
 * whole used area instead of around each label, so a guillotine needs a few straight cuts, and
 * the QR zone's edge is one of those lines. Nothing here is interactive — the page is printed
 * once and discarded — so a strict content security policy forbids scripts and remote loads.
 */
import { labelLayoutSpecs, labelsPerSheet, type LabelLayout } from '../../shared/labels/contract';

export type PrintableLabel = {
  readonly svg: string;
  readonly captionNumber: string;
  readonly captionName: string;
};

const pageWidth = 210;
const pageHeight = 297;
const lineWidth = 0.15;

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
    '<div class="text">' +
    `<div class="number">${escapeHtml(label.captionNumber)}</div>` +
    `<div class="name">${escapeHtml(label.captionName)}</div>` +
    '</div>' +
    `<div class="qr">${label.svg}</div>` +
    '</div>'
  );
}

/** Full-length lines over the first `usedRows` rows: row borders, column borders and QR edges. */
function cutLinesHtml(layout: LabelLayout, usedRows: number): string {
  const { columns, rows, stripWidth, stripHeight } = labelLayoutSpecs[layout];
  const marginLeft = (pageWidth - columns * stripWidth) / 2;
  const marginTop = (pageHeight - rows * stripHeight) / 2;
  const height = usedRows * stripHeight;
  const horizontal = Array.from({ length: usedRows + 1 }, (_, row) => {
    const top = marginTop + row * stripHeight;
    return `<i class="cut" style="left:0;top:${top}mm;width:${pageWidth}mm;height:0;border-top-width:${lineWidth}mm"></i>`;
  });
  const verticalXs = Array.from({ length: columns }, (_, column) => {
    const left = marginLeft + column * stripWidth;
    return [left, left + stripWidth - stripHeight];
  }).flat();
  verticalXs.push(marginLeft + columns * stripWidth);
  const vertical = verticalXs.map(
    (left) =>
      `<i class="cut" style="left:${left}mm;top:${marginTop}mm;width:0;height:${height}mm;border-left-width:${lineWidth}mm"></i>`,
  );
  return [...horizontal, ...vertical].join('');
}

export function buildLabelSheetHtml(input: {
  readonly layout: LabelLayout;
  readonly labels: readonly PrintableLabel[];
}): string {
  const spec = labelLayoutSpecs[input.layout];
  const { columns, rows, stripWidth, stripHeight, qr } = spec;
  const perPage = labelsPerSheet(input.layout);
  const marginLeft = (pageWidth - columns * stripWidth) / 2;
  const marginTop = (pageHeight - rows * stripHeight) / 2;
  const pages: string[] = [];
  for (let start = 0; start < input.labels.length; start += perPage) {
    const onPage = input.labels.slice(start, start + perPage);
    const cuts = cutLinesHtml(input.layout, Math.ceil(onPage.length / columns));
    pages.push(
      `<section class="page">${cuts}<div class="strips">${onPage.map(labelHtml).join('')}</div></section>`,
    );
  }
  return `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
@page { size: A4; margin: 0; }
html, body { margin: 0; padding: 0; font-family: sans-serif; }
.page { position: relative; width: ${pageWidth}mm; height: ${pageHeight}mm; overflow: hidden; break-after: page; }
.page:last-child { break-after: auto; }
.cut { position: absolute; border: 0 solid #aaa; }
.strips {
  position: absolute; left: ${marginLeft}mm; top: ${marginTop}mm;
  display: grid;
  grid-template-columns: repeat(${columns}, ${stripWidth}mm);
  grid-auto-rows: ${stripHeight}mm;
}
.label { box-sizing: border-box; display: flex; overflow: hidden; }
.text {
  box-sizing: border-box; flex: 1 1 0; min-width: 0; padding: 3mm;
  display: flex; flex-direction: column; justify-content: center; gap: 1mm;
}
.number { font-size: ${spec.numberPt}pt; font-weight: bold; overflow-wrap: anywhere; }
.name {
  font-size: ${spec.namePt}pt; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: ${spec.nameLines}; -webkit-box-orient: vertical; overflow: hidden;
}
.qr {
  box-sizing: border-box; flex: 0 0 ${stripHeight}mm; width: ${stripHeight}mm;
  height: ${stripHeight}mm; padding: ${(stripHeight - qr) / 2}mm;
}
.qr svg { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}
