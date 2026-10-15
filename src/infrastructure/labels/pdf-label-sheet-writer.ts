/**
 * Writes a label sheet as a PDF. The PDF itself is made by the injected `printHtmlToPdf`
 * (Chromium, owned by the composition root); this adapter only draws the codes, builds the page
 * and saves the bytes, and reports any failure on the way as `LABEL_WRITE_FAILURE`.
 */
import { err, ok, type Result } from '../../domain/result';
import type {
  LabelSheet,
  LabelSheetWriter,
  LabelWriteFailure,
} from '../../application/labels/ports';
import { renderQrSvg } from './label-qr-svg';
import { buildLabelSheetHtml } from './label-sheet-html';

export class PdfLabelSheetWriter implements LabelSheetWriter {
  public constructor(
    private readonly printHtmlToPdf: (html: string) => Promise<Uint8Array>,
    private readonly writeFile: (path: string, bytes: Uint8Array) => void,
  ) {}

  public async write(input: {
    readonly destinationPath: string;
    readonly sheet: LabelSheet;
  }): Promise<Result<void, LabelWriteFailure>> {
    try {
      // Copies of one card share a payload; draw each distinct code once.
      const drawn = new Map<string, string>();
      const labels = input.sheet.labels.map((label) => {
        let svg = drawn.get(label.payload);
        if (svg === undefined) {
          svg = renderQrSvg(label.payload);
          drawn.set(label.payload, svg);
        }
        return { svg, captionNumber: label.captionNumber, captionName: label.captionName };
      });
      const bytes = await this.printHtmlToPdf(
        buildLabelSheetHtml({
          layout: input.sheet.layout,
          startCell: input.sheet.startCell,
          labels,
        }),
      );
      this.writeFile(input.destinationPath, bytes);
      return ok(undefined);
    } catch (error) {
      return err({
        code: 'LABEL_WRITE_FAILURE',
        message: `Не вдалося створити PDF: ${error instanceof Error ? error.message : 'невідома помилка'}`,
      });
    }
  }
}
