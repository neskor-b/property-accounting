import type { DocxTemplateEngine } from '../../application/document-templates/ports';
import { readTemplateTags } from './docxtemplater-tags';
import { renderTemplate } from './docxtemplater-renderer';

export class DocxtemplaterTemplateEngine implements DocxTemplateEngine {
  readTags = readTemplateTags;
  render = renderTemplate;
}
