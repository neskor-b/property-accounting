/**
 * The printable page for a label sheet: A4 sections of strips in two columns, each strip a text
 * zone (number and name) beside a square QR zone. Cut lines are drawn across the whole used area
 * instead of around each label, so a guillotine needs a few straight cuts, and the QR zone's edge
 * is one of those lines. Nothing here is interactive — the page is printed once and discarded —
 * so a strict content security policy forbids scripts and remote loads.
 */

export type PrintableLabel = {
  readonly svg: string;
  readonly captionNumber: string;
  readonly captionName: string;
};

const columns = 2;
const rows = 7;
const perPage = columns * rows;
/** Millimetres. A strip is 90 × 36: a 54 mm text zone and a 36 mm QR square holding a 30 mm QR. */
const stripWidth = 90;
const stripHeight = 36;
const qrZoneWidth = 36;
const marginLeft = (210 - columns * stripWidth) / 2;
const marginTop = (297 - rows * stripHeight) / 2;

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

/** Full-length lines over the rows a page actually uses: row borders, column borders and QR edges. */
function cutLinesHtml(usedRows: number): string {
  const height = usedRows * stripHeight;
  const horizontal = Array.from({ length: usedRows + 1 }, (_, row) => {
    const top = marginTop + row * stripHeight;
    return `<i class="cut" style="left:0;top:${top}mm;width:210mm;height:0;border-top-width:0.15mm"></i>`;
  });
  const verticalXs = Array.from({ length: columns }, (_, column) => {
    const left = marginLeft + column * stripWidth;
    return [left, left + stripWidth - qrZoneWidth];
  }).flat();
  verticalXs.push(marginLeft + columns * stripWidth);
  const vertical = verticalXs.map(
    (left) =>
      `<i class="cut" style="left:${left}mm;top:${marginTop}mm;width:0;height:${height}mm;border-left-width:0.15mm"></i>`,
  );
  return [...horizontal, ...vertical].join('');
}

export function buildLabelSheetHtml(input: { readonly labels: readonly PrintableLabel[] }): string {
  const pages: string[] = [];
  for (let start = 0; start < input.labels.length; start += perPage) {
    const onPage = input.labels.slice(start, start + perPage);
    const cells = onPage.map(labelHtml).join('');
    pages.push(
      `<section class="page">${cutLinesHtml(Math.ceil(onPage.length / columns))}` +
        `<div class="strips">${cells}</div></section>`,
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
.page { position: relative; width: 210mm; height: 297mm; overflow: hidden; break-after: page; }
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
.number { font-size: 11pt; font-weight: bold; overflow-wrap: anywhere; }
.name {
  font-size: 9pt; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.qr {
  box-sizing: border-box; flex: 0 0 ${qrZoneWidth}mm; width: ${qrZoneWidth}mm;
  height: ${stripHeight}mm; padding: 3mm;
}
.qr svg { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}
