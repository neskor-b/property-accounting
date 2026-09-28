import { emptyLayout, parseLayout, validateLayout, type GenerationValuesError, type LayoutFormatError, type TemplateLayout } from '../../../domain/document-templates';
import { err, ok, type Result } from '../../../domain/result';
import type { DocxTemplateEngine, MarkingViewDto, TemplateCompileError, TemplateSourceError } from '../../ports/docx-template-engine';
import type { DocumentTemplateRepository, TemplateSummary } from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type TemplateFailure =
  | TemplateSourceError
  | TemplateCompileError
  | LayoutFormatError
  | GenerationValuesError
  | { code: 'TEMPLATE_SOURCE_NOT_DOCX' | 'TEMPLATE_SOURCE_TOO_LARGE' | 'TEMPLATE_NOT_FOUND' | 'GENERATED_DOCUMENT_NOT_FOUND' | 'FILE_OPEN_FAILED' | 'STORAGE_FAILURE' | 'TEMPLATE_NAME_INVALID' | 'GENERATED_DOCUMENT_TITLE_INVALID'; message: string }
  | { code: 'CATALOG_RECORD_NOT_FOUND'; message: string; recordType: 'DOCUMENT'; recordId: string };

export type TemplateSourceIdentity = { createId(): string; sha256(bytes: Uint8Array): string };

export const storageFailure: TemplateFailure = { code: 'STORAGE_FAILURE', message: 'Не вдалося зберегти дані документа' };
export const templateNotFound: TemplateFailure = { code: 'TEMPLATE_NOT_FOUND', message: 'Шаблон не знайдено' };

export function validTitle(title: string): boolean {
  return title.trim().length > 0 && title.trim().length <= 200;
}

export class ManageDocumentTemplates<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: DocumentTemplateRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
    private readonly identity: TemplateSourceIdentity,
  ) {}

  public import(input: { fileName: string; bytes: Uint8Array }): Promise<Result<{ id: string }, TemplateFailure>> {
    if (!/\.docx$/i.test(input.fileName)) return Promise.resolve(err({
      code: 'TEMPLATE_SOURCE_NOT_DOCX',
      message: 'Підтримуються лише файли .docx. Збережіть документ у Word як .docx',
    }));
    if (input.bytes.length > 10 * 1024 * 1024) return Promise.resolve(err({
      code: 'TEMPLATE_SOURCE_TOO_LARGE', message: 'Розмір шаблону перевищує 10 МБ',
    }));
    const source = this.engine.readMarkingView(input.bytes);
    if (!source.ok) return Promise.resolve(source);
    const name = input.fileName.slice(0, -5);
    if (!validTitle(name)) return Promise.resolve(err({ code: 'TEMPLATE_NAME_INVALID', message: 'Назва шаблону має містити від 1 до 200 символів' }));
    return this.transactions.run<{ id: string }, TemplateFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const id = this.identity.createId();
        this.repository.insert({ transaction, template: {
          id, name, sourceFileName: input.fileName, sourceBytes: input.bytes,
          sourceSha256: this.identity.sha256(input.bytes), layoutJson: JSON.stringify(emptyLayout()),
        } });
        return ok({ id });
      },
    });
  }

  public get(id: string): Promise<Result<{ template: TemplateSummary; layout: TemplateLayout; view: MarkingViewDto }, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id });
        if (!template) return err(templateNotFound);
        const parsed = parseLayout(template.layoutJson);
        if (!parsed.ok) return parsed;
        const view = this.engine.readMarkingView(template.sourceBytes);
        if (!view.ok) return view;
        const summary = this.repository.list({ transaction }).find((candidate) => candidate.id === id);
        if (!summary) return err(templateNotFound);
        return ok({ template: summary, layout: parsed.value, view: view.value.view });
      },
    });
  }

  public saveLayout(input: { id: string; layout: TemplateLayout }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id: input.id });
        if (!template) return err(templateNotFound);
        const view = this.engine.readMarkingView(template.sourceBytes);
        if (!view.ok) return view;
        const valid = validateLayout(input.layout, view.value.structure);
        if (!valid.ok) return valid;
        const compiled = this.engine.compile(template.sourceBytes, input.layout);
        if (!compiled.ok) return compiled;
        const inspected = this.engine.inspect(compiled.value);
        if (!inspected.ok) return inspected;
        this.repository.saveLayout({ transaction, id: input.id, layoutJson: JSON.stringify(input.layout) });
        return ok(undefined);
      },
    });
  }

  public rename(input: { id: string; name: string }): Promise<Result<void, TemplateFailure>> {
    const name = input.name.trim();
    if (!validTitle(name)) return Promise.resolve(err({ code: 'TEMPLATE_NAME_INVALID', message: 'Назва шаблону має містити від 1 до 200 символів' }));
    return this.transactions.run({ persistenceFailure: storageFailure, work: (transaction) => {
      if (!this.repository.find({ transaction, id: input.id })) return err(templateNotFound);
      this.repository.rename({ transaction, id: input.id, name });
      return ok(undefined);
    } });
  }

  public delete(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({ persistenceFailure: storageFailure, work: (transaction) => {
      if (!this.repository.find({ transaction, id })) return err(templateNotFound);
      this.repository.delete({ transaction, id });
      return ok(undefined);
    } });
  }

  public readOriginal(id: string): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>> {
    return this.transactions.run({ persistenceFailure: storageFailure, work: (transaction) => {
      const template = this.repository.find({ transaction, id });
      return template ? ok({ fileName: template.sourceFileName, bytes: template.sourceBytes }) : err(templateNotFound);
    } });
  }

  public list(): Promise<Result<readonly TemplateSummary[], TemplateFailure>> {
    return this.transactions.run({ persistenceFailure: storageFailure, work: (transaction) => ok(this.repository.list({ transaction })) });
  }
}
