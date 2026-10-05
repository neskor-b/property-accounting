import type { Page } from '../../ports/catalog-repositories';
import type {
  AvailableBalanceDto,
  AvailableBalanceQuery,
  SourcePeopleQuery,
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../ports/operation-queries';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeQuery(query: OperationJournalQuery): OperationJournalQuery {
  const requestedLimit = Number.isFinite(query.limit)
    ? query.limit ?? DEFAULT_PAGE_LIMIT
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? query.offset ?? 0 : 0;
  return {
    ...query,
    operationTypeId: optionalText(query.operationTypeId),
    dateFrom: optionalText(query.dateFrom),
    dateTo: optionalText(query.dateTo),
    // Дефолт «усі», не «проведені»: §15.11 вимагає знайти чернетку, і
    // журнал — єдине місце, де вона видима взагалі (§8.3).
    state: query.state ?? 'ALL',
    editedOnly: query.editedOnly === true ? true : undefined,
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
  };
}

/** Tier 3: екранні читання журналу й картки операції. Нічого не пише. */
export class ViewOperations {
  public constructor(private readonly repository: OperationQueryRepository) {}

  public list(query: OperationJournalQuery): Promise<Page<OperationJournalRowDto>> {
    return this.repository.list(normalizeQuery(query));
  }

  public getCard(operationId: string): Promise<OperationCardDto | null> {
    return this.repository.getCard(operationId);
  }

  public availableBalances(
    query: AvailableBalanceQuery,
  ): Promise<readonly AvailableBalanceDto[]> {
    const inventoryItemIds = [
      ...new Set(query.inventoryItemIds.map((id) => id.trim()).filter(Boolean)),
    ].slice(0, MAXIMUM_PAGE_LIMIT);
    if (inventoryItemIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.repository.availableBalances({ ...query, inventoryItemIds });
  }

  public sourcePeople(query: SourcePeopleQuery): Promise<readonly string[]> {
    return this.repository.sourcePeople(query);
  }
}
