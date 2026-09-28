import { buildRenderData, parseLayout, validateGenerationValues, type GenerationValues } from '../../../domain/document-templates';
import { err, ok, type Result } from '../../../domain/result';
import type { DocxTemplateEngine } from '../../ports/docx-template-engine';
import type { DocumentTemplateRepository, GeneratedDocumentRepository } from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';
import { storageFailure, templateNotFound, validTitle, type TemplateFailure } from './manage-document-templates';

export class GenerateDocument<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly templates: DocumentTemplateRepository<Transaction>,
    private readonly generated: GeneratedDocumentRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
  ) {}

  public generate(input: { templateId: string; values: GenerationValues; title: string; documentId: string | null }): Promise<Result<{ id: string; fileName: string }, TemplateFailure>> {
    const title = input.title.trim();
    if (!validTitle(title)) return Promise.resolve(err({ code: 'GENERATED_DOCUMENT_TITLE_INVALID', message: 'Назва документа має містити від 1 до 200 символів' }));
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.templates.find({ transaction, id: input.templateId });
        if (!template) return err(templateNotFound);
        const layout = parseLayout(template.layoutJson);
        if (!layout.ok) return layout;
        const values = validateGenerationValues(layout.value, input.values);
        if (!values.ok) return values;
        const renderData = buildRenderData(layout.value, values.value);
        const compiled = this.engine.compile(template.sourceBytes, layout.value);
        if (!compiled.ok) return compiled;
        const rendered = this.engine.render(compiled.value, renderData);
        if (!rendered.ok) return rendered;
        if (input.documentId && !this.generated.documentExists({ transaction, documentId: input.documentId })) {
          return err({ code: 'CATALOG_RECORD_NOT_FOUND', message: 'Документ не знайдено', recordType: 'DOCUMENT', recordId: input.documentId });
        }
        const fileName = `${title.replace(/[\\:*?"<>|]/g, '_').replaceAll('/', '_')}.docx`;
        const stored = this.generated.insert({ transaction, document: {
          templateId: template.id, templateName: template.name, documentId: input.documentId,
          title, fileName, fileBytes: rendered.value, inputValuesJson: JSON.stringify(input.values),
        } });
        return ok({ id: stored.id, fileName });
      },
    });
  }
}
