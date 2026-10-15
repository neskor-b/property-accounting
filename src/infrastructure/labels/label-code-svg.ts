/**
 * Draws one code as an inline SVG string: a QR code (error correction M) or a Code 128 barcode
 * without its own text, since the label prints the caption itself. Throws when the library
 * refuses the content; the caller turns that into `LABEL_WRITE_FAILURE`.
 */
// The package root is resolvable only through conditional exports; `./node` is the entry both
// TypeScript and the bundler resolve, which the import plugin cannot read.
// eslint-disable-next-line import/no-unresolved
import bwipjs from 'bwip-js/node';

// Symbol-specific options such as `eclevel` are accepted at runtime but missing from the library's
// typings; a variable, unlike an object literal, is not checked for extra properties.
const qrOptions = { bcid: 'qrcode', eclevel: 'M', padding: 2 };
const barcodeOptions = { bcid: 'code128', height: 12, includetext: false, padding: 2 };

export function renderCodeSvg(kind: 'QR' | 'BARCODE', payload: string): string {
  return bwipjs.toSVG({ ...(kind === 'QR' ? qrOptions : barcodeOptions), text: payload });
}
