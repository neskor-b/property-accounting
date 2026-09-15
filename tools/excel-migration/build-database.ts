import type { OperationDraft } from '../../src/domain/operations';
import { toMilli } from './parse-workbook';
import { ALREADY_PLACED } from './parse-report';
import type { PricedReportLine } from './match-prices';
import type { MigrationServices } from './migration-services';
import type { CardDraft, Placement } from './reconcile';
import type { SeedIds } from './seed';

export type ReportPlacement = {
  readonly line: PricedReportLine;
  readonly sheet: string;
  readonly alreadyPlaced: boolean;
};

export type BuildInput = {
  readonly cards: readonly CardDraft[];
  readonly placements: readonly Placement[];
  readonly report: readonly ReportPlacement[];
  readonly personLocations: ReadonlyMap<string, string>;
  readonly reportDocumentNumber: string;
  readonly reportDocumentDate: string;
  readonly operationDate: string;
};

export type BuildOutcome = {
  readonly cardIds: ReadonlyMap<string, string>;
  readonly operationCount: number;
  readonly skippedRows: readonly number[];
};

export const MEDICAL_POINT_LOCATION = 'Медичний пункт';
export const REPORT_BOOK_NAME = '№ 5';

const REPORT_NUMBER_BOUND = 10000;
const REPORT_NUMBER_WIDTH = 4;
const GENERATED_NUMBER_PREFIX = 'GEN-INV-';
const GENERATED_NUMBER_WIDTH = 4;
const GENERATED_NUMBER_PATTERN = /^GEN-INV-(\d+)$/;

type NamedIdMaps = {
  readonly locations: Map<string, string>;
  readonly people: Map<string, string>;
  readonly books: Map<string, string>;
};

type PreparedReportPlacement = ReportPlacement & {
  readonly index: number;
  readonly quantityMilli: number;
  readonly inventoryNumber: string;
};

type MainHolderBucket = {
  readonly locationId: string;
  readonly personId: string | null;
  readonly quantities: Map<string, bigint>;
};

export function generateReportNumber(random: () => number): string {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error(
      'Випадкове значення має бути скінченним числом від 0 до 1',
    );
  }
  const sequence = Math.floor(value * REPORT_NUMBER_BOUND);
  return `${String(sequence).padStart(REPORT_NUMBER_WIDTH, '0')}/2026`;
}

function unwrap<Value>(
  result: { ok: true; value: Value } | { ok: false; error: { message: string } },
  what: string,
): Value {
  if (!result.ok) {
    throw new Error(`${what}: ${result.error.message}`);
  }
  return result.value;
}

function requiredId<Key>(
  map: ReadonlyMap<Key, string>,
  name: Key,
  kind: string,
): string {
  const id = map.get(name);
  if (id === undefined) {
    throw new Error(`${kind} «${String(name)}» не заведено`);
  }
  return id;
}

async function ensureReference(
  services: MigrationServices,
  kind: 'LOCATION' | 'RESPONSIBLE_PERSON' | 'ACCOUNTING_BOOK',
  cache: Map<string, string>,
  name: string,
): Promise<string> {
  const known = cache.get(name);
  if (known !== undefined) {
    return known;
  }
  const created = unwrap(
    await services.references.create(kind, name),
    `Не вдалося створити довідниковий запис «${name}»`,
  );
  cache.set(name, created.id);
  return created.id;
}

function appendTags(name: string, tags: readonly string[]): string {
  return `${name}${tags.map((tag) => ` [${tag}]`).join('')}`;
}

function holderKey(locationId: string, personId: string | null): string {
  return `${locationId}::${personId ?? ''}`;
}

function highestGeneratedSequence(cards: readonly CardDraft[]): bigint {
  let highest = 0n;
  for (const card of cards) {
    const match = card.inventoryNumber === null
      ? null
      : GENERATED_NUMBER_PATTERN.exec(card.inventoryNumber);
    if (match !== null) {
      const sequence = BigInt(match[1]);
      if (sequence > highest) {
        highest = sequence;
      }
    }
  }
  return highest;
}

function generatedInventoryNumber(sequence: bigint): string {
  return `${GENERATED_NUMBER_PREFIX}${sequence.toString().padStart(GENERATED_NUMBER_WIDTH, '0')}`;
}

function reportCardKey(index: number, cardIds: ReadonlyMap<string, string>): string {
  const base = `report:${String(index + 1).padStart(4, '0')}`;
  let key = base;
  let collision = 1;
  while (cardIds.has(key)) {
    key = `${base}:${collision}`;
    collision += 1;
  }
  return key;
}

function alreadyPlacedCard(
  entry: ReportPlacement,
  cards: readonly CardDraft[],
): CardDraft {
  const identity = ALREADY_PLACED.find(({ prefix }) =>
    entry.line.name.startsWith(prefix),
  );
  if (identity === undefined) {
    throw new Error(
      `Вже рознесена позиція рапорту «${entry.line.name}» не відповідає жодному правилу зіставлення`,
    );
  }
  const matches = cards.filter((card) => card.name.startsWith(identity.prefix));
  if (matches.length === 0) {
    throw new Error(
      `Для вже рознесеної позиції рапорту «${entry.line.name}» не знайдено картки в основній таблиці`,
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `Для вже рознесеної позиції рапорту «${entry.line.name}» знайдено кілька карток (${matches.length}) в основній таблиці`,
    );
  }
  return matches[0];
}

function prepareFreshReport(
  report: readonly ReportPlacement[],
  cards: readonly CardDraft[],
): readonly PreparedReportPlacement[] {
  let generatedSequence = highestGeneratedSequence(cards);
  const prepared: PreparedReportPlacement[] = [];
  for (const [index, entry] of report.entries()) {
    if (entry.alreadyPlaced) {
      continue;
    }
    let quantityMilli: number;
    try {
      quantityMilli = toMilli(entry.line.quantity);
    } catch {
      throw new Error(
        `Невірна кількість у рапорті для «${entry.line.name}»: значення має бути скінченним, мати не більше трьох десяткових знаків і вміщуватися в безпечний числовий діапазон`,
      );
    }
    generatedSequence += 1n;
    prepared.push({
      ...entry,
      index,
      quantityMilli,
      inventoryNumber: generatedInventoryNumber(generatedSequence),
    });
  }
  return prepared;
}

function addQuantity(
  quantities: Map<string, bigint>,
  inventoryItemId: string,
  quantityMilli: number,
  row: number,
): void {
  if (!Number.isSafeInteger(quantityMilli)) {
    throw new Error(`Кількість у рядку ${row} має бути цілим безпечним числом`);
  }
  const sum = (quantities.get(inventoryItemId) ?? 0n) + BigInt(quantityMilli);
  if (
    sum > BigInt(Number.MAX_SAFE_INTEGER) ||
    sum < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new Error(
      `Сума кількостей для однієї картки у рядку ${row} перевищує безпечний числовий діапазон`,
    );
  }
  quantities.set(inventoryItemId, sum);
}

async function createReferences(
  services: MigrationServices,
  input: BuildInput,
): Promise<NamedIdMaps> {
  const maps: NamedIdMaps = {
    locations: new Map(),
    people: new Map(),
    books: new Map(),
  };

  for (const placement of input.placements) {
    await ensureReference(services, 'LOCATION', maps.locations, placement.section);
  }
  for (const section of input.personLocations.values()) {
    await ensureReference(services, 'LOCATION', maps.locations, section);
  }
  await ensureReference(
    services,
    'LOCATION',
    maps.locations,
    MEDICAL_POINT_LOCATION,
  );
  for (const placement of input.placements) {
    if (placement.person !== null) {
      await ensureReference(services, 'RESPONSIBLE_PERSON', maps.people, placement.person);
    }
  }
  for (const entry of input.report) {
    await ensureReference(services, 'RESPONSIBLE_PERSON', maps.people, entry.line.person);
  }
  for (const card of input.cards) {
    if (card.bookName !== null) {
      await ensureReference(services, 'ACCOUNTING_BOOK', maps.books, card.bookName);
    }
  }
  if (input.report.length > 0) {
    await ensureReference(
      services,
      'ACCOUNTING_BOOK',
      maps.books,
      REPORT_BOOK_NAME,
    );
  }
  return maps;
}

export async function buildDatabase(
  services: MigrationServices,
  ids: SeedIds,
  input: BuildInput,
): Promise<BuildOutcome> {
  const corrections = input.report
    .filter((entry) => entry.alreadyPlaced)
    .map((entry) => ({ entry, card: alreadyPlacedCard(entry, input.cards) }));
  const freshReport = prepareFreshReport(input.report, input.cards);
  const references = await createReferences(services, input);

  const cardIds = new Map<string, string>();
  for (const card of input.cards) {
    if (cardIds.has(card.key)) {
      throw new Error(`Ключ картки «${card.key}» повторюється`);
    }
    if (card.inventoryNumber === null) {
      throw new Error(`Картка «${card.name}» не має присвоєного інвентарного номера`);
    }
    const created = unwrap(
      await services.inventory.create({
        inventoryNumber: card.inventoryNumber,
        name: appendTags(card.name, card.tags),
        unit: card.unit,
        unitPriceMinor: card.priceMinor,
        bookId: card.bookName === null
          ? null
          : requiredId(references.books, card.bookName, 'Книгу обліку'),
        sheet: card.sheet,
      }),
      `Не вдалося створити картку «${card.name}» (${card.inventoryNumber})`,
    );
    cardIds.set(card.key, created.id);
  }

  const reportBookId = input.report.length === 0
    ? null
    : requiredId(references.books, REPORT_BOOK_NAME, 'Книгу обліку');
  for (const { entry, card: correctedCard } of corrections) {
    const cardId = requiredId(cardIds, correctedCard.key, 'Картку');
    unwrap(
      await services.inventory.update(cardId, {
        inventoryNumber: correctedCard.inventoryNumber as string,
        name: appendTags(correctedCard.name, correctedCard.tags),
        unit: correctedCard.unit,
        unitPriceMinor: correctedCard.priceMinor,
        bookId: reportBookId,
        sheet: entry.sheet,
      }),
      `Не вдалося виправити картку «${correctedCard.name}» за рапортом`,
    );
  }

  const reportCardIds = new Map<number, string>();
  for (const entry of freshReport) {
    const created = unwrap(
      await services.inventory.create({
        inventoryNumber: entry.inventoryNumber,
        name: entry.line.name,
        unit: entry.line.unit,
        unitPriceMinor: entry.line.priceMinor,
        bookId: reportBookId,
        sheet: entry.sheet,
      }),
      `Не вдалося створити картку рапорту «${entry.line.name}»`,
    );
    const key = reportCardKey(entry.index, cardIds);
    cardIds.set(key, created.id);
    reportCardIds.set(entry.index, created.id);
  }

  const skippedRows: number[] = [];
  const byHolder = new Map<string, MainHolderBucket>();
  for (const placement of input.placements) {
    if (placement.quantityMilli === null) {
      skippedRows.push(placement.row);
      continue;
    }
    const locationId = requiredId(
      references.locations,
      placement.section,
      'Місце зберігання',
    );
    const personId = placement.person === null
      ? null
      : requiredId(references.people, placement.person, 'Відповідальну особу');
    const key = holderKey(locationId, personId);
    const bucket = byHolder.get(key) ?? {
      locationId,
      personId,
      quantities: new Map<string, bigint>(),
    };
    const inventoryItemId = requiredId(cardIds, placement.cardKey, 'Картку');
    addQuantity(
      bucket.quantities,
      inventoryItemId,
      placement.quantityMilli,
      placement.row,
    );
    byHolder.set(key, bucket);
  }

  let operationCount = 0;
  const openingTypeId = requiredId(
    ids.operationTypeIds,
    'Початковий залишок',
    'Тип операції',
  );
  for (const bucket of byHolder.values()) {
    const draft: OperationDraft = {
      operationTypeId: openingTypeId,
      state: 'POSTED',
      operationDate: input.operationDate,
      note: 'Перенесення з Excel',
      documentId: null,
      source: null,
      destination: {
        locationId: bucket.locationId,
        personId: bucket.personId,
      },
      lines: [...bucket.quantities].map(([inventoryItemId, quantity]) => ({
        inventoryItemId,
        quantityMilli: Number(quantity),
      })),
    };
    unwrap(
      await services.operations.execute(draft),
      'Не вдалося провести початковий залишок',
    );
    operationCount += 1;
  }

  if (freshReport.length > 0) {
    const document = unwrap(
      await services.documents.create({
        documentTypeId: requiredId(
          ids.documentTypeIds,
          'Рапорт',
          'Тип документа',
        ),
        number: input.reportDocumentNumber,
        documentDate: input.reportDocumentDate,
        registerId: null,
        registerEntryNumber: null,
        registeredOn: null,
        note: 'Перезакріплення майна з медичної служби',
        statusId: requiredId(ids.statusIds, 'Виконано', 'Статус'),
        isSigned: true,
      }),
      'Не вдалося створити документ «Рапорт»',
    );
    const receiptTypeId = requiredId(
      ids.operationTypeIds,
      'Надходження ззовні',
      'Тип операції',
    );
    const byPerson = new Map<string, PreparedReportPlacement[]>();
    for (const entry of freshReport) {
      const entries = byPerson.get(entry.line.person) ?? [];
      entries.push(entry);
      byPerson.set(entry.line.person, entries);
    }
    for (const [person, entries] of byPerson) {
      const section = input.personLocations.get(person) ?? MEDICAL_POINT_LOCATION;
      unwrap(
        await services.operations.execute({
          operationTypeId: receiptTypeId,
          state: 'POSTED',
          operationDate: input.operationDate,
          note: 'Перезакріплення за рапортом',
          documentId: document.document.id,
          source: null,
          destination: {
            locationId: requiredId(
              references.locations,
              section,
              'Місце зберігання',
            ),
            personId: requiredId(references.people, person, 'Відповідальну особу'),
          },
          lines: entries.map((entry) => ({
            inventoryItemId: requiredId(
              reportCardIds,
              entry.index,
              'Картку рапорту',
            ),
            quantityMilli: entry.quantityMilli,
          })),
        }),
        `Не вдалося провести надходження за рапортом для «${person}»`,
      );
      operationCount += 1;
    }
  }

  return {
    cardIds,
    operationCount,
    skippedRows: skippedRows.sort((left, right) => left - right),
  };
}
