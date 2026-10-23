import type { Result } from '../../domain/result';
import { ok } from '../../domain/result';
import type { DocumentDto } from '../../shared/documents/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import type { InventoryFilters } from './ports';

const stateHeadingLabels = {
  ACTIVE: 'активні',
  ARCHIVED: 'архівні',
  ALL: 'усі',
} as const;

const serviceStateHeadingLabels = {
  STORED: 'на зберіганні',
  PARTIAL: 'частково в експлуатації',
  IN_SERVICE: 'в експлуатації',
} as const;

/** The same label the document field and the filter chip show (§8.2). */
function documentHeadingLabel(
  document: Pick<DocumentDto, 'documentTypeName' | 'number' | 'documentDate'>,
): string {
  const label = `${document.documentTypeName} · ${document.number ?? 'Без номера'}`;
  return document.documentDate ? `${label} · ${document.documentDate}` : label;
}

/** `2026-03-10` → `10.03.2026`. */
export function formatDateLabel(calendarDate: string): string {
  const [year, month, day] = calendarDate.split('-');
  return `${day}.${month}.${year}`;
}

/**
 * The heading lines every inventory spreadsheet shares: one line per applied filter, named by the
 * reference it points at, then the state line. A filter whose reference is gone adds no line.
 * Fails only with what reading the references or documents fails with.
 */
export async function describeInventoryFilters(input: {
  readonly filters: InventoryFilters;
  readonly references: ReferenceQuery;
  readonly documents: Pick<DocumentQueries, 'list'>;
}): Promise<Result<readonly string[], InventoryFailure>> {
  const { filters, references, documents } = input;
  const lines: string[] = [];
  if (filters.bookId) {
    const book = await references.get('ACCOUNTING_BOOK', filters.bookId);
    if (!book.ok) return book;
    if (book.value) {
      lines.push(`Книга обліку: ${book.value.name}`);
    }
  }
  if (filters.sheet) {
    lines.push(`Аркуш: ${filters.sheet}`);
  }
  if (filters.categoryId) {
    const category = await references.get('INVENTORY_CATEGORY', filters.categoryId);
    if (!category.ok) return category;
    if (category.value) {
      lines.push(`Категорія: ${category.value.name}`);
    }
  }
  if (filters.sourceId) {
    const source = await references.get('INVENTORY_SOURCE', filters.sourceId);
    if (!source.ok) return source;
    if (source.value) {
      lines.push(`Джерело: ${source.value.name}`);
    }
  }
  if (filters.locationId) {
    const location = await references.get('LOCATION', filters.locationId);
    if (!location.ok) return location;
    if (location.value) {
      lines.push(`Місце зберігання: ${location.value.name}`);
    }
  }
  if (filters.personId) {
    const person = await references.get('RESPONSIBLE_PERSON', filters.personId);
    if (!person.ok) return person;
    if (person.value) {
      lines.push(`Відповідальна особа: ${person.value.name}`);
    }
  }
  if (filters.documentId) {
    const page = await documents.list({
      query: '',
      ids: [filters.documentId],
      limit: 1,
      offset: 0,
    });
    if (!page.ok) return page;
    const document = page.value.items[0];
    if (document) {
      lines.push(`Документ: ${documentHeadingLabel(document)}`);
    }
  }
  for (const [key, label] of [
    ['bookId', 'Книга обліку: не зазначено'],
    ['categoryId', 'Категорія: не зазначено'],
    ['sourceId', 'Джерело: не зазначено'],
    ['personId', 'Відповідальна особа: не закріплено'],
  ] as const) {
    if (filters[key] === null) lines.push(label);
  }
  if (filters.positiveBalanceOnly) lines.push('Лише позитивний залишок');
  if (filters.balanceServiceState)
    lines.push(`Частка: ${serviceStateHeadingLabels[filters.balanceServiceState]}`);
  lines.push(`Стан: ${stateHeadingLabels[filters.state ?? 'ACTIVE']}`);
  if (filters.serviceState) {
    lines.push(`Експлуатація: ${serviceStateHeadingLabels[filters.serviceState]}`);
  }
  return ok(lines);
}

/** ` — <place>, <person>` for the holder filters that name something, or an empty string. */
export async function holderFilterSuffix(
  filters: InventoryFilters,
  references: ReferenceQuery,
): Promise<Result<string, InventoryFailure>> {
  const names: string[] = [];
  if (filters.locationId) {
    const location = await references.get('LOCATION', filters.locationId);
    if (!location.ok) return location;
    if (location.value) {
      names.push(location.value.name);
    }
  }
  if (filters.personId) {
    const person = await references.get('RESPONSIBLE_PERSON', filters.personId);
    if (!person.ok) return person;
    if (person.value) {
      names.push(person.value.name);
    }
  }
  if (filters.personId === null) names.push('не закріплено');
  return ok(names.length > 0 ? ` — ${names.join(', ')}` : '');
}
