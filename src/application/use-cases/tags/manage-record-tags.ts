import { err, ok, type Result } from '../../../domain/result';
import { normalizeTagLabels, type TagLabelError } from '../../../domain/tags';
import type {
  RecordTagError,
  RecordTagRepository,
  RecordTagTarget,
} from '../../ports/record-tag-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type RecordTagFailure = RecordTagError | TagLabelError;

/**
 * Tier 2. A label is not an attribute of the business fact: the operation state is deliberately not
 * checked here — a posted operation can be labelled, and this does not go
 * through `PostOperation`, so it does not set the "edited" mark.
 */
export class ManageRecordTags<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: RecordTagRepository<Transaction>,
  ) {}

  public setDocumentTags(
    documentId: string,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    return this.setTags({ kind: 'DOCUMENT', recordId: documentId }, labels);
  }

  public setOperationTags(
    operationId: string,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    return this.setTags({ kind: 'OPERATION', recordId: operationId }, labels);
  }

  private setTags(
    target: RecordTagTarget,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    return this.transactions.run<readonly string[], RecordTagFailure>({
      persistenceFailure: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося зберегти позначки',
      },
      work: (transaction) => {
        if (!this.repository.targetExists({ transaction, target })) {
          return err({
            code: target.kind === 'DOCUMENT' ? 'DOCUMENT_NOT_FOUND' : 'OPERATION_NOT_FOUND',
            message: target.kind === 'DOCUMENT' ? 'Документ не знайдено' : 'Операцію не знайдено',
          });
        }

        const normalized = normalizeTagLabels(labels);
        if (!normalized.ok) return normalized;

        this.repository.replaceTags({ transaction, target, labels: normalized.value });
        return ok(normalized.value);
      },
    });
  }
}
