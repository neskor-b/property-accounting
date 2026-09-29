import type { DocxTemplateEngine } from '../../application/ports/docx-template-engine';
import { readTemplateTags } from './docxtemplater-tags';
import { renderTemplate } from './docxtemplater-renderer';

export class DocxtemplaterTemplateEngine implements DocxTemplateEngine {
  readTags = readTemplateTags;
  render = renderTemplate;
}
