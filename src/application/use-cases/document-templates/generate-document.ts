import {
  buildRenderData,
  buildTemplateForm,
  validateGenerationValues,
  type GenerationValues,
} from '../../../domain/document-templates';
import { err, ok, type Result } from '../../../domain/result';
import type { DocxTemplateEngine } from '../../ports/docx-template-engine';
import type {
  DocumentTemplateRepository,
  GeneratedDocumentRepository,
} from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';
import {
  storageFailure,
  templateNotFound,
  validTitle,
  type TemplateFailure,
} from './manage-document-templates';

function fileNameForTitle(title: string): string {
  const encoder = new TextEncoder();
  const invalid = '/\\:*?"<>|';
  let baseName = '';
  let bytes = 0;
  for (const character of title) {
    const codePoint = character.codePointAt(0) ?? 0;
    const safe =
      codePoint < 32 ||
      codePoint === 127 ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff) ||
      invalid.includes(character)
        ? '_'
        : character;
    const width = encoder.encode(safe).length;
    if (bytes + width > 250) break;
    baseName += safe;
    bytes += width;
  }
  baseName = baseName.replace(/[ .]+$/u, '') || '_';
  if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:[ .]*\..*)?$/iu.test(baseName)) {
    baseName = `_${baseName}`;
  }
  const characters = Array.from(baseName);
  while (encoder.encode(characters.join('')).length > 250) characters.pop();
  baseName = characters.join('').replace(/[ .]+$/u, '') || '_';
  return `${baseName}.docx`;
}

export class GenerateDocument<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly templates: DocumentTemplateRepository<Transaction>,
    private readonly generated: GeneratedDocumentRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
  ) {}

  public generate(input: {
    templateId: string;
    values: GenerationValues;
    title: string;
    documentId: string | null;
  }): Promise<Result<{ id: string; fileName: string }, TemplateFailure>> {
    const title = input.title.trim();
    if (!validTitle(title))
      return Promise.resolve(
        err({
          code: 'GENERATED_DOCUMENT_TITLE_INVALID',
          message: 'Назва документа має містити від 1 до 200 символів',
        }),
      );
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.templates.find({ transaction, id: input.templateId });
        if (!template) return err(templateNotFound);
        const tags = this.engine.readTags(template.sourceBytes);
        if (!tags.ok) return tags;
        const form = buildTemplateForm(tags.value);
        if (!form.ok) return form;
        const values = validateGenerationValues(form.value, input.values);
        if (!values.ok) return values;
        const renderData = buildRenderData(form.value, values.value);
        const rendered = this.engine.render(template.sourceBytes, renderData);
        if (!rendered.ok) return rendered;
        if (
          input.documentId &&
          !this.generated.documentExists({ transaction, documentId: input.documentId })
        ) {
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Документ не знайдено',
            recordType: 'DOCUMENT',
            recordId: input.documentId,
          });
        }
        const fileName = fileNameForTitle(title);
        const stored = this.generated.insert({
          transaction,
          document: {
            templateId: template.id,
            templateName: template.name,
            documentId: input.documentId,
            title,
            fileName,
            fileBytes: rendered.value,
            inputValuesJson: JSON.stringify(input.values),
          },
        });
        return ok({ id: stored.id, fileName });
      },
    });
  }
}
