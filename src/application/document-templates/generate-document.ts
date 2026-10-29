import { storageFailure } from '../storage-failure';
import type { TemplateFailure } from './failures';
import {
  autofillTargetsOf,
  buildRenderData,
  validateComputations,
  computeTemplateValues,
  checkGenerationSource,
  buildTemplateForm,
  validateGenerationValues,
  type GenerationSource,
  type GenerationValues,
} from '../../domain/document-templates';
import { err, ok, type Result } from '../../domain/result';
import type {
  DocxTemplateEngine,
  TemplateWriter,
  GeneratedDocumentWriter,
  TemplateAutofillWriter,
} from './ports';
import type { TransactionRunner } from '../transaction-runner';
import { templateNotFound, validTitle } from './template-commands';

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

/**
 * Validates configured values and stores the generated document atomically. A non-null `source`
 * must be an operation of the same document whose choices fit the template; it is refused with
 * `GENERATION_SOURCE_INVALID` before anything is written, otherwise its choices are remembered
 * per operation type and the operation is recorded with the file.
 */
export class GenerateDocument<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly templates: TemplateWriter<Transaction>,
    private readonly generated: GeneratedDocumentWriter<Transaction>,
    private readonly autofill: TemplateAutofillWriter<Transaction>,
    private readonly engine: DocxTemplateEngine,
  ) {}

  public generate(input: {
    templateId: string;
    values: GenerationValues;
    title: string;
    documentId: string | null;
    source: GenerationSource | null;
  }): Promise<Result<{ id: string; fileName: string }, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const title = input.title.trim();
        if (!validTitle(title))
          return err({
            code: 'GENERATED_DOCUMENT_TITLE_INVALID',
            message: 'Назва документа має містити від 1 до 200 символів',
          });
        const template = this.templates.find(transaction, { id: input.templateId });
        if (!template) return err(templateNotFound);
        const tags = this.engine.readTags(template.sourceBytes);
        if (!tags.ok) return tags;
        const form = buildTemplateForm(tags.value);
        if (!form.ok) return form;
        const values = validateGenerationValues(form.value, input.values);
        if (!values.ok) return values;
        const fieldKinds = this.templates.listFieldKinds(transaction, { templateId: template.id });
        const configuration = validateComputations({ form: form.value, fieldKinds });
        if (!configuration.ok) return configuration;
        const computed = computeTemplateValues({
          form: form.value,
          fieldKinds,
          values: values.value,
        });
        if (computed.issues.length > 0)
          return err({
            code: 'GENERATION_VALUES_INVALID',
            message: computed.issues[0].message,
            keys: computed.issues.map((issue) => issue.name),
          });
        const renderData = buildRenderData(form.value, computed.values);
        const rendered = this.engine.render(template.sourceBytes, renderData);
        if (!rendered.ok) return rendered;
        if (
          input.documentId &&
          !this.generated.documentExists(transaction, { documentId: input.documentId })
        ) {
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Документ не знайдено',
            recordType: 'DOCUMENT',
            recordId: input.documentId,
          });
        }
        let validSource: { operationTypeId: string; source: GenerationSource } | null = null;
        if (input.source) {
          const sourceOperation = this.autofill.findOperation(transaction, {
            operationId: input.source.operationId,
          });
          const targets = autofillTargetsOf({
            form: form.value,
            fieldKinds: this.templates.listFieldKinds(transaction, { templateId: template.id }),
            roles: this.templates.listRoles(transaction, { templateId: template.id }),
          });
          if (
            !sourceOperation ||
            input.documentId === null ||
            !sourceOperation.basisDocumentIds.includes(input.documentId) ||
            !checkGenerationSource({ targets, source: input.source })
          )
            return err({
              code: 'GENERATION_SOURCE_INVALID',
              message: 'Операцію-джерело не знайдено серед операцій документа',
            });
          validSource = { operationTypeId: sourceOperation.operationTypeId, source: input.source };
        }
        const fileName = fileNameForTitle(title);
        const stored = this.generated.insert(transaction, {
          document: {
            templateId: template.id,
            templateName: template.name,
            documentId: input.documentId,
            title,
            fileName,
            fileBytes: rendered.value,
            inputValuesJson: JSON.stringify(computed.values),
          },
        });
        if (validSource) {
          this.autofill.saveChoices(transaction, {
            templateId: template.id,
            operationTypeId: validSource.operationTypeId,
            source: validSource.source,
          });
          this.autofill.recordSourceOperation(transaction, {
            generatedDocumentId: stored.id,
            operationId: validSource.source.operationId,
          });
        }
        return ok({ id: stored.id, fileName });
      },
    });
  }
}
