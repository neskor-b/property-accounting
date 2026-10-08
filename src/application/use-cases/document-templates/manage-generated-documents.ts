import {
  buildTemplateForm,
  discardUnknownValues,
  type GenerationValues,
} from '../../../domain/document-templates';
import { err, ok, type Result } from '../../../domain/result';
import type {
  DocumentTemplateRepository,
  GeneratedDocumentRepository,
  GeneratedDocumentSearch,
  GeneratedDocumentSummary,
} from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';
import type { DocxTemplateEngine } from '../../ports/docx-template-engine';
import { storageFailure, validTitle, type TemplateFailure } from './manage-document-templates';

const generatedNotFound: TemplateFailure = {
  code: 'GENERATED_DOCUMENT_NOT_FOUND',
  message: 'Сформований документ не знайдено',
};

function parseValues(json: string): Result<GenerationValues, TemplateFailure> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    parsed = null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  const record = parsed as Record<string, unknown>;
  if (
    Object.keys(record).length !== 2 ||
    typeof record.fields !== 'object' ||
    record.fields === null ||
    Array.isArray(record.fields) ||
    typeof record.lists !== 'object' ||
    record.lists === null ||
    Array.isArray(record.lists)
  )
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  const fields = record.fields as Record<string, unknown>;
  const lists = record.lists as Record<string, unknown>;
  if (
    Object.values(fields).some((value) => typeof value !== 'string') ||
    Object.values(lists).some(
      (rows) =>
        !Array.isArray(rows) ||
        rows.some(
          (row) =>
            typeof row !== 'object' ||
            row === null ||
            Array.isArray(row) ||
            Object.values(row).some((value) => typeof value !== 'string'),
        ),
    )
  )
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  return ok(parsed as GenerationValues);
}

export class ManageGeneratedDocuments<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly templates: DocumentTemplateRepository<Transaction>,
    private readonly generated: GeneratedDocumentRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
  ) {}

  public list(
    search: GeneratedDocumentSearch,
  ): Promise<
    Result<{ items: readonly GeneratedDocumentSummary[]; total: number }, TemplateFailure>
  > {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => ok(this.generated.list({ transaction, search })),
    });
  }

  public rename(input: { id: string; title: string }): Promise<Result<void, TemplateFailure>> {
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
        if (!this.generated.find({ transaction, id: input.id })) return err(generatedNotFound);
        this.generated.rename({ transaction, id: input.id, title });
        return ok(undefined);
      },
    });
  }

  public link(input: { id: string; documentId: string }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find({ transaction, id: input.id })) return err(generatedNotFound);
        if (!this.generated.documentExists({ transaction, documentId: input.documentId }))
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Документ не знайдено',
            recordType: 'DOCUMENT',
            recordId: input.documentId,
          });
        this.generated.setDocument({ transaction, id: input.id, documentId: input.documentId });
        return ok(undefined);
      },
    });
  }

  public unlink(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find({ transaction, id })) return err(generatedNotFound);
        this.generated.setDocument({ transaction, id, documentId: null });
        return ok(undefined);
      },
    });
  }

  public delete(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find({ transaction, id })) return err(generatedNotFound);
        this.generated.delete({ transaction, id });
        return ok(undefined);
      },
    });
  }

  public readFile(
    id: string,
  ): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const document = this.generated.find({ transaction, id });
        return document
          ? ok({ fileName: document.fileName, bytes: document.fileBytes })
          : err(generatedNotFound);
      },
    });
  }

  public getValues(
    id: string,
  ): Promise<
    Result<
      { templateId: string; values: GenerationValues; discardedLabels: readonly string[] },
      TemplateFailure
    >
  > {
    return this.transactions.run<
      { templateId: string; values: GenerationValues; discardedLabels: readonly string[] },
      TemplateFailure
    >({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const document = this.generated.find({ transaction, id });
        if (!document) return err(generatedNotFound);
        const parsedValues = parseValues(document.inputValuesJson);
        if (!parsedValues.ok) return parsedValues;
        if (document.templateId === null)
          return err({ code: 'TEMPLATE_NOT_FOUND', message: 'Шаблон не знайдено' });
        const template = this.templates.find({ transaction, id: document.templateId });
        if (!template) return err({ code: 'TEMPLATE_NOT_FOUND', message: 'Шаблон не знайдено' });
        const tags = this.engine.readTags(template.sourceBytes);
        if (!tags.ok) return tags;
        const form = buildTemplateForm(tags.value);
        if (!form.ok) return form;
        return ok({
          templateId: template.id,
          ...discardUnknownValues(form.value, parsedValues.value),
        });
      },
    });
  }
}
