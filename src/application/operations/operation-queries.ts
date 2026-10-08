import { ok } from '../../domain/result';
import type {
  OperationJournalQuery,
  AvailableBalanceQuery,
  SourcePeopleQuery,
  OperationReader,
} from './ports';
const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeQuery(query: OperationJournalQuery): OperationJournalQuery {
  const requestedLimit = Number.isFinite(query.limit)
    ? (query.limit ?? DEFAULT_PAGE_LIMIT)
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? (query.offset ?? 0) : 0;
  return {
    ...query,
    operationTypeId: optionalText(query.operationTypeId),
    dateFrom: optionalText(query.dateFrom),
    dateTo: optionalText(query.dateTo),
    // Default is "all", not "posted": §15.11 requires finding a draft, and
    // the journal is the only place where it is visible at all (§8.3).
    state: query.state ?? 'ALL',
    editedOnly: query.editedOnly === true ? true : undefined,
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
  };
}

/** Screen reads of the journal and the operation card. Writes nothing. */
export class OperationQueries {
  public constructor(private readonly repository: OperationReader) {}

  public list(query: OperationJournalQuery) {
    return this.repository.list(normalizeQuery(query));
  }

  public getCard(operationId: string) {
    return this.repository.getCard(operationId);
  }

  public availableBalances(query: AvailableBalanceQuery) {
    const inventoryItemIds = [
      ...new Set(query.inventoryItemIds.map((id) => id.trim()).filter(Boolean)),
    ].slice(0, MAXIMUM_PAGE_LIMIT);
    if (inventoryItemIds.length === 0) {
      return Promise.resolve(ok([]));
    }
    return this.repository.availableBalances({ ...query, inventoryItemIds });
  }

  public sourcePeople(query: SourcePeopleQuery) {
    return this.repository.sourcePeople(query);
  }
  /** Reconciles the stored projection with the posted journal without writing it. */
  public checkBalances() {
    return this.repository.checkBalances();
  }
}
