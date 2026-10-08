import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { err, ok, type Result } from '../../domain/result';
import type { TemplateRenderError } from '../../application/ports/docx-template-engine';

export function renderTemplate(
  templateBytes: Uint8Array,
  data: Record<string, unknown>,
): Result<Uint8Array, TemplateRenderError> {
  try {
    const template = new Docxtemplater(new PizZip(templateBytes), {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
      errorLogging: false,
    });
    return ok(
      template.render(data).getZip().generate({ type: 'uint8array', compression: 'DEFLATE' }),
    );
  } catch {
    return err({
      code: 'TEMPLATE_RENDER_FAILED',
      message: 'Не вдалося сформувати документ із шаблону',
    });
  }
}
