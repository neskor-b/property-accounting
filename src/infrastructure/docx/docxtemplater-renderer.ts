import Docxtemplater from 'docxtemplater';
import InspectModule from 'docxtemplater/js/inspect-module';
import PizZip from 'pizzip';
import { err, ok, type Result } from '../../domain/result';
import type { TemplateCompileError } from '../../application/ports/docx-template-engine';

const failure = (): TemplateCompileError => ({ code: 'TEMPLATE_COMPILE_FAILED', message: 'Не вдалося обробити шаблон DOCX' });

function template(bytes: Uint8Array, inspect: boolean): Docxtemplater {
  return new Docxtemplater(new PizZip(bytes), {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '',
    errorLogging: false,
    ...(inspect ? { modules: [new InspectModule()] } : {}),
  });
}

export function inspectTemplate(templateBytes: Uint8Array): Result<void, TemplateCompileError> {
  try {
    template(templateBytes, true);
    return ok(undefined);
  } catch {
    return err(failure());
  }
}

export function renderTemplate(templateBytes: Uint8Array, data: Record<string, unknown>): Result<Uint8Array, TemplateCompileError> {
  try {
    return ok(template(templateBytes, false).render(data).getZip().generate({ type: 'uint8array', compression: 'DEFLATE' }));
  } catch {
    return err(failure());
  }
}
