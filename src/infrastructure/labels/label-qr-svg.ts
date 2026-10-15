/**
 * Draws a QR code (error correction M) as an inline SVG string. The quiet zone is left to the
 * label layout, not the drawing. Throws when the library refuses the content; the caller turns
 * that into `LABEL_WRITE_FAILURE`.
 */
// The package root is resolvable only through conditional exports; `./node` is the entry both
// TypeScript and the bundler resolve, which the import plugin cannot read.
// eslint-disable-next-line import/no-unresolved
import bwipjs from 'bwip-js/node';

// Symbol-specific options such as `eclevel` are accepted at runtime but missing from the library's
// typings; a variable, unlike an object literal, is not checked for extra properties.
const qrOptions = { bcid: 'qrcode', eclevel: 'M', padding: 0 };

export function renderQrSvg(payload: string): string {
  return bwipjs.toSVG({ ...qrOptions, text: payload });
}
