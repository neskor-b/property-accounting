import { storageFailure } from '../storage-failure';
import type { TemplateFailure } from './failures';
import { err, ok, type Result } from '../../domain/result';
import type { GeneratedDocumentWriter } from './ports';
import type { TransactionRunner } from '../ports/transaction-runner';

import { validTitle } from './template-commands';

const generatedNotFound: TemplateFailure = {
  code: 'GENERATED_DOCUMENT_NOT_FOUND',
  message: 'Сформований документ не знайдено',
};

/** Changes generated-document metadata and links in one owned transaction per command. */
export class GeneratedDocumentCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly generated: GeneratedDocumentWriter<Transaction>,
  ) {}

  public rename(input: { id: string; title: string }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const title = input.title.trim();
        if (!validTitle(title))
          return err({
              code: 'GENERATED_DOCUMENT_TITLE_INVALID',
              message: 'Назва документа має містити від 1 до 200 символів',
            });
        if (!this.generated.find(transaction, { id: input.id })) return err(generatedNotFound);
        this.generated.rename(transaction, { id: input.id, title });
        return ok(undefined);
      },
    });
  }

  public link(input: { id: string; documentId: string }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find(transaction, { id: input.id })) return err(generatedNotFound);
        if (!this.generated.documentExists(transaction, { documentId: input.documentId }))
          return err({
            code: 'CATALOG_RECORD_NOT_FOUND',
            message: 'Документ не знайдено',
            recordType: 'DOCUMENT',
            recordId: input.documentId,
          });
        this.generated.setDocument(transaction, { id: input.id, documentId: input.documentId });
        return ok(undefined);
      },
    });
  }

  public unlink(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find(transaction, { id })) return err(generatedNotFound);
        this.generated.setDocument(transaction, { id, documentId: null });
        return ok(undefined);
      },
    });
  }

  public delete(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.generated.find(transaction, { id })) return err(generatedNotFound);
        this.generated.delete(transaction, { id });
        return ok(undefined);
      },
    });
  }
}
