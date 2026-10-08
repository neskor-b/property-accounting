import { normalizeReferenceName } from '../../domain/reference-name';
import { err, ok, type Result } from '../../domain/result';
import type { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import type {
  ReferenceCreateRequest,
  ReferenceDeactivateRequest,
  ReferenceDto,
  ReferenceKind,
  ReferenceUpdateRequest,
} from '../../shared/references/contract';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { ReferencesFailure } from './failures';

type StoreTransaction = Parameters<SqliteReferenceStore['insert']>[0];

function recordNotFound(kind: ReferenceKind, id: string): ReferencesFailure {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Довідниковий запис не знайдено',
    recordType: kind,
    recordId: id,
  };
}

/**
 * Creates, renames and deactivates records of any reference kind. Tier 3: the only rule is a
 * non-empty trimmed name, and the store is called directly (`docs/rules/backend.md` §2).
 */
export class ReferenceCommands {
  public constructor(
    private readonly transactions: TransactionRunner<StoreTransaction>,
    private readonly store: SqliteReferenceStore,
  ) {}

  public create(request: ReferenceCreateRequest): Promise<Result<ReferenceDto, ReferencesFailure>> {
    return this.transactions.run<ReferenceDto, ReferencesFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = normalizeReferenceName(request.name);
        if (!name.ok) return name;
        return ok(this.store.insert(transaction, { kind: request.kind, name: name.value }));
      },
    });
  }

  /** Fails with `CATALOG_RECORD_NOT_FOUND` when no record `id` of `kind` exists. */
  public update(request: ReferenceUpdateRequest): Promise<Result<ReferenceDto, ReferencesFailure>> {
    return this.transactions.run<ReferenceDto, ReferencesFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = normalizeReferenceName(request.name);
        if (!name.ok) return name;
        const renamed = this.store.rename(transaction, { ...request, name: name.value });
        return renamed ? ok(renamed) : err(recordNotFound(request.kind, request.id));
      },
    });
  }

  /** The row stays; fails with `CATALOG_RECORD_NOT_FOUND` when no record `id` of `kind` exists. */
  public deactivate(request: ReferenceDeactivateRequest): Promise<Result<void, ReferencesFailure>> {
    return this.transactions.run<void, ReferencesFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) =>
        this.store.deactivate(transaction, request)
          ? ok(undefined)
          : err(recordNotFound(request.kind, request.id)),
    });
  }
}
