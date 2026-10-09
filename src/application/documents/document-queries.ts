import type { Result } from '../../domain/result';
import type { PageDto } from '../../shared/contracts';
import type {
  DocumentCardDto,
  DocumentDto,
  DocumentSearchRequest,
} from '../../shared/documents/contract';
import type { StorageFailure } from '../storage-failure';
import type { DocumentListQuery, DocumentReader } from './ports';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

function normalizeSearch(query: DocumentSearchRequest): DocumentListQuery {
  const requestedLimit = Number.isFinite(query.limit)
    ? (query.limit ?? DEFAULT_PAGE_LIMIT)
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? (query.offset ?? 0) : 0;
  return {
    ...query,
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
    ...(query.documentTypeIds === undefined
      ? {}
      : { documentTypeIds: [...new Set(query.documentTypeIds)] }),
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
}

/** Screen reads of documents; never writes. */
export class DocumentQueries {
  public constructor(private readonly reader: DocumentReader) {}

  /** The page bounds are clamped to 1–200 (default 50); an empty `ids` or `documentTypeIds` selects nothing. */
  public list(
    query: DocumentSearchRequest,
  ): Promise<Result<PageDto<DocumentDto>, StorageFailure>> {
    return Promise.resolve(this.reader.list(normalizeSearch(query)));
  }

  /** `null` in the value — no such document. */
  public getCard(id: string): Promise<Result<DocumentCardDto | null, StorageFailure>> {
    return Promise.resolve(this.reader.getCard(id));
  }
}
