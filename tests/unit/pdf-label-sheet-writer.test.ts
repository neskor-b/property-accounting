import { describe, expect, it } from 'vitest';
import { PdfLabelSheetWriter } from '../../src/infrastructure/labels/pdf-label-sheet-writer';
import type { LabelSheet } from '../../src/application/labels/ports';

const sheet: LabelSheet = {
  layout: 'STANDARD',
  startCell: 1,
  labels: [{ payload: 'Найменування: Стілець', captionNumber: 'N-1', captionName: 'Стілець' }],
};

describe('PdfLabelSheetWriter', () => {
  it('prints the sheet html and writes the bytes to the destination', async () => {
    const written: { path: string; bytes: Uint8Array }[] = [];
    let printedHtml = '';
    const writer = new PdfLabelSheetWriter(
      async (html) => {
        printedHtml = html;
        return new Uint8Array([1, 2, 3]);
      },
      (path, bytes) => written.push({ path, bytes }),
    );
    const result = await writer.write({ destinationPath: '/tmp/out.pdf', sheet });
    expect(result.ok).toBe(true);
    expect(printedHtml).toContain('<svg');
    expect(printedHtml).toContain('N-1');
    expect(written).toEqual([{ path: '/tmp/out.pdf', bytes: new Uint8Array([1, 2, 3]) }]);
  });

  it('draws a code once for copies of one card', async () => {
    let printedHtml = '';
    const writer = new PdfLabelSheetWriter(
      async (html) => {
        printedHtml = html;
        return new Uint8Array([1]);
      },
      () => undefined,
    );
    const twice: LabelSheet = { ...sheet, labels: [sheet.labels[0], sheet.labels[0]] };
    await writer.write({ destinationPath: '/tmp/out.pdf', sheet: twice });
    expect(printedHtml.split('<svg').length - 1).toBe(2);
  });

  it('reports a printing failure as LABEL_WRITE_FAILURE', async () => {
    const writer = new PdfLabelSheetWriter(
      async () => {
        throw new Error('printer exploded');
      },
      () => undefined,
    );
    const result = await writer.write({ destinationPath: '/tmp/out.pdf', sheet });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABEL_WRITE_FAILURE');
  });

  it('reports a file write failure as LABEL_WRITE_FAILURE', async () => {
    const writer = new PdfLabelSheetWriter(
      async () => new Uint8Array([1]),
      () => {
        throw new Error('disk full');
      },
    );
    const result = await writer.write({ destinationPath: '/tmp/out.pdf', sheet });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABEL_WRITE_FAILURE');
  });
});
