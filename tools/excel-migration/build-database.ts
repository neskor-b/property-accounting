import { isValidCalendarDate } from '../../src/domain/calendar-date';
import {
  validateDocumentInput,
  type DocumentInput,
} from '../../src/domain/documents';
import { validateInventoryDetails } from '../../src/domain/inventory';
import type { OperationDraft } from '../../src/domain/operations';
import { validateQuantityMilli } from '../../src/domain/quantity';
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
  readonly cardKey: string;
};

type PreparedMainCard = Omit<CardDraft, 'inventoryNumber'> & {
  readonly inventoryNumber: string;
};

type AlreadyPlacedCorrection = {
  readonly entry: ReportPlacement;
  readonly card: PreparedMainCard;
};

type MainHolderPlan = {
  readonly section: string;
  readonly person: string | null;
  readonly quantities: ReadonlyMap<string, number>;
};

type BuildPlan = {
  readonly cards: readonly PreparedMainCard[];
  readonly corrections: readonly AlreadyPlacedCorrection[];
  readonly freshReport: readonly PreparedReportPlacement[];
  readonly reportDocument: DocumentInput;
  readonly reportLocations: ReadonlyMap<string, string>;
  readonly mainHolders: readonly MainHolderPlan[];
  readonly skippedRows: readonly number[];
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

function reportCardKey(index: number, cardKeys: ReadonlySet<string>): string {
  const base = `report:${String(index + 1).padStart(4, '0')}`;
  let key = base;
  let collision = 1;
  while (cardKeys.has(key)) {
    key = `${base}:${collision}`;
    collision += 1;
  }
  return key;
}

function alreadyPlacedIdentity(entry: ReportPlacement): {
  readonly prefix: string;
  readonly sheet: string;
} {
  const identity = ALREADY_PLACED.find(({ prefix }) =>
    entry.line.name.startsWith(prefix),
  );
  if (identity === undefined) {
    throw new Error(
      `Вже рознесена позиція рапорту «${entry.line.name}» не відповідає жодному правилу зіставлення`,
    );
  }
  if (entry.sheet !== identity.sheet) {
    throw new Error(
      `Вже рознесена позиція «${entry.line.name}» має аркуш «${identity.sheet}», а не «${entry.sheet}»`,
    );
  }
  return identity;
}

function alreadyPlacedCard(
  entry: ReportPlacement,
  identity: { readonly prefix: string },
  cards: readonly PreparedMainCard[],
): PreparedMainCard {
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

function prepareCorrections(
  report: readonly ReportPlacement[],
  cards: readonly PreparedMainCard[],
): readonly AlreadyPlacedCorrection[] {
  const usedIdentities = new Set<string>();
  const usedCardKeys = new Set<string>();
  const corrections: AlreadyPlacedCorrection[] = [];
  for (const entry of report) {
    if (!entry.alreadyPlaced) {
      continue;
    }
    const identity = alreadyPlacedIdentity(entry);
    if (usedIdentities.has(identity.prefix)) {
      throw new Error(
        `Вже рознесена позиція з префіксом «${identity.prefix}» повторюється в рапорті`,
      );
    }
    const card = alreadyPlacedCard(entry, identity, cards);
    if (usedCardKeys.has(card.key)) {
      throw new Error(
        `Картку «${card.name}» повторно використано для кількох вже рознесених позицій рапорту`,
      );
    }
    usedIdentities.add(identity.prefix);
    usedCardKeys.add(card.key);
    corrections.push({ entry, card });
  }
  return corrections;
}

function prepareFreshReport(
  report: readonly ReportPlacement[],
  cards: readonly PreparedMainCard[],
): readonly PreparedReportPlacement[] {
  let generatedSequence = highestGeneratedSequence(cards);
  const inventoryNumbers = new Set(cards.map((card) => card.inventoryNumber));
  const cardKeys = new Set(cards.map((card) => card.key));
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
    const quantityValidation = validateQuantityMilli(quantityMilli);
    if (!quantityValidation.ok) {
      throw new Error(
        `Невірна кількість у рапорті для «${entry.line.name}»: ${quantityValidation.error.message}`,
      );
    }
    generatedSequence += 1n;
    const inventoryNumber = generatedInventoryNumber(generatedSequence);
    if (inventoryNumbers.has(inventoryNumber)) {
      throw new Error(
        `Згенерований інвентарний номер «${inventoryNumber}» уже використано`,
      );
    }
    const cardKey = reportCardKey(index, cardKeys);
    const details = validateInventoryDetails({
      inventoryNumber,
      name: entry.line.name,
      unit: entry.line.unit,
      unitPriceMinor: entry.line.priceMinor,
      bookId: null,
      sheet: entry.sheet,
    });
    if (!details.ok) {
      throw new Error(
        `Невірна картка рапорту «${entry.line.name}»: ${details.error.message}`,
      );
    }
    inventoryNumbers.add(inventoryNumber);
    cardKeys.add(cardKey);
    prepared.push({
      ...entry,
      index,
      quantityMilli,
      inventoryNumber,
      cardKey,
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

function prepareCards(cards: readonly CardDraft[]): readonly PreparedMainCard[] {
  const keys = new Set<string>();
  const inventoryNumbers = new Set<string>();
  return cards.map((card) => {
    if (card.key.trim().length === 0) {
      throw new Error('Ключ картки не може бути порожнім');
    }
    if (keys.has(card.key)) {
      throw new Error(`Ключ картки «${card.key}» повторюється`);
    }
    if (card.inventoryNumber === null) {
      throw new Error(`Картка «${card.name}» не має присвоєного інвентарного номера`);
    }
    const validated = validateInventoryDetails({
      inventoryNumber: card.inventoryNumber,
      name: appendTags(card.name, card.tags),
      unit: card.unit,
      unitPriceMinor: card.priceMinor,
      bookId: null,
      sheet: card.sheet,
    });
    if (!validated.ok) {
      throw new Error(`Невірна картка «${card.name}»: ${validated.error.message}`);
    }
    if (inventoryNumbers.has(validated.value.inventoryNumber)) {
      throw new Error(
        `Інвентарний номер «${validated.value.inventoryNumber}» повторюється в основних картках`,
      );
    }
    if (card.bookName !== null && card.bookName.trim().length === 0) {
      throw new Error(`Назва книги обліку картки «${card.name}» не може бути порожньою`);
    }
    keys.add(card.key);
    inventoryNumbers.add(validated.value.inventoryNumber);
    return {
      ...card,
      inventoryNumber: validated.value.inventoryNumber,
      name: validated.value.name,
      unit: validated.value.unit,
      priceMinor: validated.value.unitPriceMinor,
    };
  });
}

function prepareMainHolders(
  placements: readonly Placement[],
  cards: readonly PreparedMainCard[],
): { readonly holders: readonly MainHolderPlan[]; readonly skippedRows: readonly number[] } {
  const cardKeys = new Set(cards.map((card) => card.key));
  const skippedRows: number[] = [];
  const buckets = new Map<string, {
    readonly section: string;
    readonly person: string | null;
    readonly quantities: Map<string, bigint>;
  }>();

  for (const placement of placements) {
    if (!cardKeys.has(placement.cardKey)) {
      throw new Error(
        `Рядок ${placement.row} посилається на невідому картку «${placement.cardKey}»`,
      );
    }
    if (placement.section.trim().length === 0) {
      throw new Error(`У рядку ${placement.row} не вказано місце зберігання`);
    }
    if (placement.person !== null && placement.person.trim().length === 0) {
      throw new Error(`У рядку ${placement.row} вказано порожню відповідальну особу`);
    }
    if (placement.quantityMilli === null) {
      skippedRows.push(placement.row);
      continue;
    }
    const quantityValidation = validateQuantityMilli(placement.quantityMilli);
    if (!quantityValidation.ok) {
      throw new Error(
        `Невірна кількість у рядку ${placement.row}: ${quantityValidation.error.message}`,
      );
    }
    const key = JSON.stringify([placement.section, placement.person]);
    const bucket = buckets.get(key) ?? {
      section: placement.section,
      person: placement.person,
      quantities: new Map<string, bigint>(),
    };
    addQuantity(
      bucket.quantities,
      placement.cardKey,
      placement.quantityMilli,
      placement.row,
    );
    buckets.set(key, bucket);
  }

  const holders = [...buckets.values()].map((bucket) => {
    const quantities = new Map<string, number>();
    for (const [cardKey, quantity] of bucket.quantities) {
      if (quantity > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(
          `Сума кількостей для картки «${cardKey}» перевищує безпечний числовий діапазон`,
        );
      }
      const quantityMilli = Number(quantity);
      const validation = validateQuantityMilli(quantityMilli);
      if (!validation.ok) {
        throw new Error(
          `Невірна сума кількостей для картки «${cardKey}»: ${validation.error.message}`,
        );
      }
      quantities.set(cardKey, quantityMilli);
    }
    return {
      section: bucket.section,
      person: bucket.person,
      quantities,
    };
  });
  return {
    holders,
    skippedRows: skippedRows.sort((left, right) => left - right),
  };
}

function personSectionsOf(placements: readonly Placement[]): ReadonlyMap<string, ReadonlySet<string>> {
  const sections = new Map<string, Set<string>>();
  for (const placement of placements) {
    if (placement.person === null) {
      continue;
    }
    const known = sections.get(placement.person) ?? new Set<string>();
    known.add(placement.section);
    sections.set(placement.person, known);
  }
  return sections;
}

export function deriveReportLocations(input: {
  readonly placements: readonly Placement[];
  readonly reportPeople: readonly string[];
  readonly personLocations: ReadonlyMap<string, string>;
}): ReadonlyMap<string, string> {
  const personSections = personSectionsOf(input.placements);
  for (const [person, section] of input.personLocations) {
    const sections = personSections.get(person);
    if (sections === undefined) {
      throw new Error(
        `Особа «${person}» з personLocations не трапляється в основній таблиці`,
      );
    }
    if (sections.size > 1) {
      throw new Error(
        `Особа «${person}» трапляється в кількох секціях основної таблиці: ${[...sections].join(', ')}`,
      );
    }
    const [actualSection] = sections;
    if (section !== actualSection) {
      throw new Error(
        `Секція «${section}» для особи «${person}» не збігається із секцією основної таблиці «${actualSection}»`,
      );
    }
  }

  const reportLocations = new Map<string, string>();
  for (const person of input.reportPeople) {
    const sections = personSections.get(person);
    if (sections === undefined) {
      reportLocations.set(person, MEDICAL_POINT_LOCATION);
      continue;
    }
    if (sections.size > 1) {
      throw new Error(
        `Особа рапорту «${person}» трапляється в кількох секціях основної таблиці: ${[...sections].join(', ')}`,
      );
    }
    const section = input.personLocations.get(person);
    if (section === undefined) {
      throw new Error(
        `Для відомої особи рапорту «${person}» немає секції у personLocations`,
      );
    }
    reportLocations.set(person, section);
  }
  return reportLocations;
}

function preflight(ids: SeedIds, input: BuildInput): BuildPlan {
  if (!isValidCalendarDate(input.operationDate)) {
    throw new Error('Дата операції має бути календарною датою у форматі YYYY-MM-DD');
  }
  const reportDocument = validateDocumentInput({
    documentTypeId: requiredId(ids.documentTypeIds, 'Рапорт', 'Тип документа'),
    number: input.reportDocumentNumber,
    documentDate: input.reportDocumentDate,
    registerId: null,
    registerEntryNumber: null,
    registeredOn: null,
    note: 'Перезакріплення майна з медичної служби',
    statusId: requiredId(ids.statusIds, 'Виконано', 'Статус'),
    isSigned: true,
  }, {
    requiresNumber: true,
    requiresDocumentDate: true,
    requiresRegister: false,
    requiresRegisterEntryNumber: false,
  });
  if (!reportDocument.ok) {
    throw new Error(`Невірні реквізити рапорту: ${reportDocument.error.message}`);
  }
  requiredId(ids.operationTypeIds, 'Початковий залишок', 'Тип операції');
  requiredId(ids.operationTypeIds, 'Надходження ззовні', 'Тип операції');

  const cards = prepareCards(input.cards);
  const corrections = prepareCorrections(input.report, cards);
  const freshReport = prepareFreshReport(input.report, cards);
  const reportLocations = deriveReportLocations({
    placements: input.placements,
    reportPeople: freshReport.map((entry) => entry.line.person),
    personLocations: input.personLocations,
  });
  const main = prepareMainHolders(input.placements, cards);
  return {
    cards,
    corrections,
    freshReport,
    reportDocument: reportDocument.value,
    reportLocations,
    mainHolders: main.holders,
    skippedRows: main.skippedRows,
  };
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

async function applyBuild(
  services: MigrationServices,
  ids: SeedIds,
  input: BuildInput,
  plan: BuildPlan,
): Promise<BuildOutcome> {
  const references = await createReferences(services, input);

  const cardIds = new Map<string, string>();
  for (const card of plan.cards) {
    const created = unwrap(
      await services.inventory.create({
        inventoryNumber: card.inventoryNumber,
        name: card.name,
        unit: card.unit,
        unitPriceMinor: card.priceMinor,
        bookId: card.bookName === null
          ? null
          : requiredId(references.books, card.bookName, 'Книгу обліку'),
        sheet: card.sheet,
        categoryId: null,
        initialServiceTerm: null,
      }),
      `Не вдалося створити картку «${card.name}» (${card.inventoryNumber})`,
    );
    cardIds.set(card.key, created.id);
  }

  const reportBookId = input.report.length === 0
    ? null
    : requiredId(references.books, REPORT_BOOK_NAME, 'Книгу обліку');
  for (const { entry, card: correctedCard } of plan.corrections) {
    const cardId = requiredId(cardIds, correctedCard.key, 'Картку');
    unwrap(
      await services.inventory.update(cardId, {
        inventoryNumber: correctedCard.inventoryNumber,
        name: correctedCard.name,
        unit: correctedCard.unit,
        unitPriceMinor: correctedCard.priceMinor,
        bookId: reportBookId,
        sheet: entry.sheet,
        categoryId: null,
        serviceTermChange: { kind: 'KEEP' },
      }),
      `Не вдалося виправити картку «${correctedCard.name}» за рапортом`,
    );
  }

  const reportCardIds = new Map<number, string>();
  for (const entry of plan.freshReport) {
    const created = unwrap(
      await services.inventory.create({
        inventoryNumber: entry.inventoryNumber,
        name: entry.line.name,
        unit: entry.line.unit,
        unitPriceMinor: entry.line.priceMinor,
        bookId: reportBookId,
        sheet: entry.sheet,
        categoryId: null,
        initialServiceTerm: null,
      }),
      `Не вдалося створити картку рапорту «${entry.line.name}»`,
    );
    cardIds.set(entry.cardKey, created.id);
    reportCardIds.set(entry.index, created.id);
  }

  const mainHolderOperations: {
    readonly locationId: string;
    readonly personId: string | null;
    readonly lines: OperationDraft['lines'];
  }[] = [];
  for (const holder of plan.mainHolders) {
    const locationId = requiredId(
      references.locations,
      holder.section,
      'Місце зберігання',
    );
    const personId = holder.person === null
      ? null
      : requiredId(references.people, holder.person, 'Відповідальну особу');
    mainHolderOperations.push({
      locationId,
      personId,
      lines: [...holder.quantities].map(([cardKey, quantityMilli]) => ({
        inventoryItemId: requiredId(cardIds, cardKey, 'Картку'),
        quantityMilli,
      })),
    });
  }

  let operationCount = 0;
  const openingTypeId = requiredId(
    ids.operationTypeIds,
    'Початковий залишок',
    'Тип операції',
  );
  for (const holder of mainHolderOperations) {
    const draft: OperationDraft = {
      operationTypeId: openingTypeId,
      state: 'POSTED',
      operationDate: input.operationDate,
      note: 'Перенесення з Excel',
      documentId: null,
      source: null,
      destination: {
        locationId: holder.locationId,
        personId: holder.personId,
      },
      lines: holder.lines,
    };
    unwrap(
      await services.operations.execute(draft),
      'Не вдалося провести початковий залишок',
    );
    operationCount += 1;
  }

  if (plan.freshReport.length > 0) {
    const document = unwrap(
      await services.documents.create(plan.reportDocument),
      'Не вдалося створити документ «Рапорт»',
    );
    const receiptTypeId = requiredId(
      ids.operationTypeIds,
      'Надходження ззовні',
      'Тип операції',
    );
    const byPerson = new Map<string, PreparedReportPlacement[]>();
    for (const entry of plan.freshReport) {
      const entries = byPerson.get(entry.line.person) ?? [];
      entries.push(entry);
      byPerson.set(entry.line.person, entries);
    }
    for (const [person, entries] of byPerson) {
      const section = requiredId(plan.reportLocations, person, 'Місце зберігання для особи');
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
    skippedRows: plan.skippedRows,
  };
}

export async function buildDatabase(
  services: MigrationServices,
  ids: SeedIds,
  input: BuildInput,
): Promise<BuildOutcome> {
  const plan = preflight(ids, input);
  return services.runAtomically(() => applyBuild(services, ids, input, plan));
}
