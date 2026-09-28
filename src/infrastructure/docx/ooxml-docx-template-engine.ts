import type { DocxTemplateEngine } from '../../application/ports/docx-template-engine';
import { readMarkingView } from './ooxml-marking-view';
import { compileTemplate } from './ooxml-template-compiler';
import { inspectTemplate, renderTemplate } from './docxtemplater-renderer';

export class OoxmlDocxTemplateEngine implements DocxTemplateEngine {
  readMarkingView = readMarkingView;
  compile = compileTemplate;
  inspect = inspectTemplate;
  render = renderTemplate;
}
