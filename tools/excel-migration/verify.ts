import { randomUUID } from 'node:crypto';
import {
  closeSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type BetterSqlite3 from 'better-sqlite3';
import { CheckDataIntegrity } from '../../src/application/use-cases/data/check-data-integrity';
import {
  allocateLineValue,
  calculateLineTotal,
  type LineValueHolder,
} from '../../src/domain/inventory';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { SqliteIntegrityChecks } from '../../src/infrastructure/database/sqlite-integrity-checks';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import {
  deriveReportLocations,
  type ReportPlacement,
} from './build-database';
import { toMilli, type WorkbookRow } from './parse-workbook';
import type { Placement } from './reconcile';
import type { SectionTotal } from './report';

export type TotalMismatch = {
  readonly section: string;
  readonly expectedQuantityMilli: number;
  readonly actualQuantityMilli: number;
  readonly expectedValueMinor: number;
  readonly actualValueMinor: number;
};

type MutableTotal = {
  quantityMilli: bigint;
  valueMinor: bigint;
};

type BalanceRow = {
  readonly inventoryItemId: string;
  readonly unitPriceMinor: number;
  readonly locationId: string;
  readonly section: string;
  readonly personId: string | null;
  readonly quantityMilli: number;
};

const maximumSafeInteger = BigInt(Number.MAX_SAFE_INTEGER);
const minimumSafeInteger = BigInt(Number.MIN_SAFE_INTEGER);

function compareSections(left: string, right: string): number {
  return left.localeCompare(right, 'uk-UA', { sensitivity: 'variant' });
}

function checkedBigInt(value: number, what: string): bigint {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${what} має бути цілим безпечним числом`);
  }
  return BigInt(value);
}

function checkedNumber(value: bigint, what: string): number {
  if (value > maximumSafeInteger || value < minimumSafeInteger) {
    throw new Error(`${what} перевищує безпечний числовий діапазон`);
  }
  return Number(value);
}

function addTotal(
  totals: Map<string, MutableTotal>,
  section: string,
  quantityMilli: number,
  valueMinor: number,
): void {
  const current = totals.get(section) ?? {
    quantityMilli: 0n,
    valueMinor: 0n,
  };
  const next = {
    quantityMilli:
      current.quantityMilli + checkedBigInt(quantityMilli, 'Кількість'),
    valueMinor: current.valueMinor + checkedBigInt(valueMinor, 'Вартість'),
  };
  checkedNumber(
    next.quantityMilli,
    `Підсумок кількості підрозділу «${section}»`,
  );
  checkedNumber(
    next.valueMinor,
    `Підсумок підрозділу «${section}»`,
  );
  totals.set(section, next);
}

function sortedTotals(
  totals: ReadonlyMap<string, MutableTotal>,
): readonly SectionTotal[] {
  return [...totals]
    .map(([section, total]) => ({
      section,
      quantityMilli: checkedNumber(
        total.quantityMilli,
        `Підсумок кількості підрозділу «${section}»`,
      ),
      valueMinor: checkedNumber(
        total.valueMinor,
        `Підсумок підрозділу «${section}»`,
      ),
    }))
    .sort((left, right) => compareSections(left.section, right.section));
}

function lineValue(input: {
  readonly unitPriceMinor: number;
  readonly quantityMilli: number;
  readonly context: string;
}): number {
  const calculated = calculateLineTotal(input);
  if (!calculated.ok) {
    throw new Error(`${input.context}: ${calculated.error.message}`);
  }
  return calculated.value;
}

export function expectedTotals(
  rows: readonly WorkbookRow[],
): readonly SectionTotal[] {
  const totals = new Map<string, MutableTotal>();
  for (const row of rows) {
    if (row.quantityMilli === null) {
      addTotal(totals, row.section, 0, 0);
      continue;
    }
    addTotal(
      totals,
      row.section,
      row.quantityMilli,
      lineValue({
        unitPriceMinor: row.priceMinor,
        quantityMilli: row.quantityMilli,
        context: `Невірна сума рядка ${row.row}`,
      }),
    );
  }
  return sortedTotals(totals);
}

export function expectedMigrationTotals(input: {
  readonly workbookRows: readonly WorkbookRow[];
  readonly placements: readonly Placement[];
  readonly report: readonly ReportPlacement[];
  readonly personLocations: ReadonlyMap<string, string>;
}): readonly SectionTotal[] {
  const freshReport = input.report.filter((entry) => !entry.alreadyPlaced);
  const reportLocations = deriveReportLocations({
    placements: input.placements,
    reportPeople: freshReport.map((entry) => entry.line.person),
    personLocations: input.personLocations,
  });
  const totals = new Map<string, MutableTotal>();
  for (const total of expectedTotals(input.workbookRows)) {
    addTotal(
      totals,
      total.section,
      total.quantityMilli,
      total.valueMinor,
    );
  }
  for (const entry of freshReport) {
    let quantityMilli: number;
    try {
      quantityMilli = toMilli(entry.line.quantity);
    } catch {
      throw new Error(
        `Невірна кількість у рапорті для «${entry.line.name}»: значення має бути скінченним, мати не більше трьох десяткових знаків і вміщуватися в безпечний числовий діапазон`,
      );
    }
    const section = reportLocations.get(entry.line.person);
    if (section === undefined) {
      throw new Error(
        `Для особи рапорту «${entry.line.person}» не визначено місце зберігання`,
      );
    }
    addTotal(
      totals,
      section,
      quantityMilli,
      lineValue({
        unitPriceMinor: entry.line.priceMinor,
        quantityMilli,
        context: `Невірна сума рапорту для «${entry.line.name}»`,
      }),
    );
  }
  return sortedTotals(totals);
}

function holderKey(holder: {
  readonly locationId: string;
  readonly personId: string | null;
}): string {
  return JSON.stringify([holder.locationId, holder.personId]);
}

export function actualTotals(
  sqlite: BetterSqlite3.Database,
): readonly SectionTotal[] {
  const rows = sqlite.prepare(`
    SELECT
      balances.inventory_item_id AS inventoryItemId,
      inventory_items.unit_price_minor AS unitPriceMinor,
      balances.location_id AS locationId,
      locations.name AS section,
      balances.responsible_person_id AS personId,
      balances.quantity_milli AS quantityMilli
    FROM balances
    JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
    JOIN locations ON locations.id = balances.location_id
    WHERE balances.quantity_milli > 0
    ORDER BY
      balances.inventory_item_id,
      balances.location_id,
      balances.responsible_person_id
  `).all() as BalanceRow[];
  const byInventory = new Map<string, {
    readonly unitPriceMinor: number;
    readonly holders: LineValueHolder[];
    readonly sections: Map<string, string>;
  }>();

  for (const row of rows) {
    const known = byInventory.get(row.inventoryItemId);
    if (known !== undefined && known.unitPriceMinor !== row.unitPriceMinor) {
      throw new Error(
        `Картка «${row.inventoryItemId}» має суперечливі ціни в залишках`,
      );
    }
    const item = known ?? {
      unitPriceMinor: row.unitPriceMinor,
      holders: [],
      sections: new Map<string, string>(),
    };
    const key = holderKey(row);
    if (item.sections.has(key)) {
      throw new Error(
        `Тримач картки «${row.inventoryItemId}» повторюється в залишках`,
      );
    }
    item.holders.push({
      locationId: row.locationId,
      personId: row.personId,
      quantityMilli: row.quantityMilli,
    });
    item.sections.set(key, row.section);
    byInventory.set(row.inventoryItemId, item);
  }

  const totals = new Map<string, MutableTotal>();
  for (const [inventoryItemId, item] of byInventory) {
    const allocation = allocateLineValue({
      unitPriceMinor: item.unitPriceMinor,
      holders: item.holders,
    });
    if (!allocation.ok) {
      throw new Error(
        `Не вдалося оцінити залишок картки «${inventoryItemId}»: ${allocation.error.message}`,
      );
    }
    for (const holder of allocation.value) {
      const section = item.sections.get(holderKey(holder));
      if (section === undefined) {
        throw new Error(
          `Для залишку картки «${inventoryItemId}» не знайдено підрозділ`,
        );
      }
      addTotal(
        totals,
        section,
        holder.quantityMilli,
        holder.valueMinor,
      );
    }
  }
  return sortedTotals(totals);
}

function uniqueTotals(
  totals: readonly SectionTotal[],
  kind: string,
): ReadonlyMap<string, SectionTotal> {
  const bySection = new Map<string, SectionTotal>();
  for (const total of totals) {
    if (bySection.has(total.section)) {
      throw new Error(
        `Підрозділ «${total.section}» повторюється у ${kind} підсумках`,
      );
    }
    checkedBigInt(total.quantityMilli, 'Кількість');
    checkedBigInt(total.valueMinor, 'Вартість');
    bySection.set(total.section, total);
  }
  return bySection;
}

export function compareTotals(
  expected: readonly SectionTotal[],
  actual: readonly SectionTotal[],
): readonly TotalMismatch[] {
  const expectedBySection = uniqueTotals(expected, 'очікуваних');
  const actualBySection = uniqueTotals(actual, 'фактичних');
  const sections = new Set([
    ...expectedBySection.keys(),
    ...actualBySection.keys(),
  ]);

  return [...sections]
    .sort(compareSections)
    .flatMap((section) => {
      const expectedTotal = expectedBySection.get(section);
      const actualTotal = actualBySection.get(section);
      const expectedQuantityMilli = expectedTotal?.quantityMilli ?? 0;
      const actualQuantityMilli = actualTotal?.quantityMilli ?? 0;
      const expectedValueMinor = expectedTotal?.valueMinor ?? 0;
      const actualValueMinor = actualTotal?.valueMinor ?? 0;
      return expectedQuantityMilli === actualQuantityMilli &&
        expectedValueMinor === actualValueMinor
        ? []
        : [{
            section,
            expectedQuantityMilli,
            actualQuantityMilli,
            expectedValueMinor,
            actualValueMinor,
          }];
    });
}

export async function assertDatabaseIntegrity(
  sqlite: BetterSqlite3.Database,
): Promise<void> {
  let schemaStamp: { readonly value: string } | undefined;
  try {
    schemaStamp = sqlite.prepare(
      "SELECT value FROM app_metadata WHERE key = 'schema_stamp'",
    ).get() as { readonly value: string } | undefined;
  } catch {
    throw new Error('Не вдалося прочитати штамп схеми міграційної бази');
  }
  if (schemaStamp?.value !== String(SCHEMA_STAMP)) {
    throw new Error(
      `Штамп схеми міграційної бази «${schemaStamp?.value ?? 'відсутній'}» не відповідає поточному «${SCHEMA_STAMP}»`,
    );
  }

  const check = new CheckDataIntegrity(
    new SqliteIntegrityChecks(sqlite),
    new SqliteOperationRepository(sqlite),
  );
  const result = await check.execute();
  if (!result.ok) {
    throw new Error(
      `Не вдалося перевірити цілісність міграційної бази: ${result.error.message}`,
    );
  }

  const problems: string[] = [];
  if (result.value.pages.status !== 'OK') {
    problems.push(
      `пошкоджені сторінки SQLite (${result.value.pages.problems.join('; ')})`,
    );
  }
  if (result.value.references.status !== 'OK') {
    problems.push('порушені зовнішні ключі');
  }
  if (result.value.balances.status === 'MISMATCH') {
    problems.push('залишки не збігаються з журналом');
  }
  if (result.value.balances.status === 'UNREPLAYABLE') {
    problems.push(`журнал неможливо відтворити (${result.value.balances.message})`);
  }
  if (problems.length > 0) {
    throw new Error(
      `Міграційну базу не можна запечатати: ${problems.join('; ')}`,
    );
  }
}

function sameFile(left: Stats, right: Stats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function inspectDestination(
  databasePath: string,
  outputPath: string,
  source: Stats,
): void {
  if (resolve(databasePath) === resolve(outputPath)) {
    throw new Error(
      'Шлях контейнера має відрізнятися від шляху вихідної бази міграції',
    );
  }

  let destination: Stats;
  try {
    destination = lstatSync(outputPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw new Error('Не вдалося перевірити шлях резервної копії міграційної бази');
  }
  if (destination.isSymbolicLink()) {
    throw new Error('Шлях контейнера не може бути символічним посиланням');
  }
  if (sameFile(source, destination)) {
    throw new Error('Шлях контейнера посилається на вихідну базу міграції');
  }
}

function removeTemporaryFile(path: string): void {
  try {
    unlinkSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new Error('Не вдалося прибрати тимчасовий файл резервної копії');
    }
  }
}

/** Читає готову SQLite лише як байти й записує окремий контейнер `.pabak`. */
export function sealDatabase(input: {
  readonly databasePath: string;
  readonly outputPath: string;
}): void {
  let body: Buffer;
  let source: Stats;
  try {
    source = statSync(input.databasePath);
    body = readFileSync(input.databasePath);
  } catch {
    throw new Error('Не вдалося прочитати вихідну базу міграції');
  }
  inspectDestination(
    input.databasePath,
    input.outputPath,
    source,
  );

  const container = encodeBackupContainer({
    schemaStamp: SCHEMA_STAMP,
    createdAt: new Date().toISOString(),
    body,
  });
  const temporaryPath = join(
    dirname(input.outputPath),
    `.${basename(input.outputPath)}.${randomUUID()}.tmp`,
  );
  let descriptor: number | null = null;
  let temporaryFileCreated = false;
  try {
    descriptor = openSync(temporaryPath, 'wx', 0o600);
    temporaryFileCreated = true;
    writeFileSync(descriptor, container);
    closeSync(descriptor);
    descriptor = null;
    renameSync(temporaryPath, input.outputPath);
    temporaryFileCreated = false;
  } catch {
    let cleanupFailed = false;
    if (descriptor !== null) {
      try {
        closeSync(descriptor);
      } catch {
        cleanupFailed = true;
      }
    }
    if (temporaryFileCreated) {
      try {
        removeTemporaryFile(temporaryPath);
      } catch {
        cleanupFailed = true;
      }
    }
    if (cleanupFailed) {
      throw new Error('Не вдалося прибрати тимчасовий файл резервної копії');
    }
    throw new Error('Не вдалося записати резервну копію міграційної бази');
  }
}
