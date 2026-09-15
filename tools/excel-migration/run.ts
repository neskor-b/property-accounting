import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import BetterSqlite3 from 'better-sqlite3';
import ExcelJS, { type CellValue } from 'exceljs';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import {
  buildDatabase,
  generateReportNumber,
  type ReportPlacement,
} from './build-database';
import { matchReportToPrices, type PriceRow, type PricedReportLine } from './match-prices';
import { createMigrationServices } from './migration-services';
import { parseWorkbookRows, toMilli, toMinor } from './parse-workbook';
import {
  allocateReportSheets,
  resolvePersonFullName,
  type ReportLine,
} from './parse-report';
import { assignGeneratedNumbers, reconcileWorkbook, type Placement } from './reconcile';
import { renderMigrationReport } from './report';
import { MIGRATION_SEED, seedConfiguration } from './seed';
import {
  actualTotals as readActualTotals,
  assertDatabaseIntegrity as checkDatabaseIntegrity,
  compareTotals,
  expectedMigrationTotals,
  sealDatabase as writeSealedDatabase,
  type TotalMismatch,
} from './verify';

export type MigrationOptions = {
  readonly workbook: string;
  readonly report: string;
  readonly prices: string;
  readonly out: string;
  readonly confirm: boolean;
};

export function readOptions(argv: readonly string[]): MigrationOptions {
  let values: ReturnType<typeof parseArgs>['values'];
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        workbook: { type: 'string' },
        report: { type: 'string' },
        prices: { type: 'string' },
        out: { type: 'string' },
        confirm: { type: 'boolean', default: false },
      },
    }));
  } catch {
    throw new Error('Некоректні аргументи командного рядка');
  }
  for (const key of ['workbook', 'report', 'prices', 'out'] as const) {
    if (!values[key]) {
      throw new Error(`Не вказано обовʼязковий аргумент --${key}`);
    }
  }
  return {
    workbook: values.workbook as string,
    report: values.report as string,
    prices: values.prices as string,
    out: values.out as string,
    confirm: values.confirm === true,
  };
}

function isFormulaValue(value: CellValue): value is Extract<
  CellValue,
  { formula: string } | { sharedFormula: string }
> {
  return typeof value === 'object' && value !== null &&
    ('formula' in value || 'sharedFormula' in value);
}

function unwrapCellValue(value: CellValue, address: string): CellValue {
  if (!isFormulaValue(value)) {
    return value;
  }
  if (value.result === undefined) {
    throw new Error(
      `Формула в комірці ${address} не має збереженого результату`,
    );
  }
  return value.result;
}

function sourceText(value: CellValue): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
}

async function loadExcelWorkbook(path: string, kind: string): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(path);
  } catch {
    throw new Error(`Не вдалося прочитати ${kind} «${path}»`);
  }
  return workbook;
}

function workbookMatrixOf(worksheet: ExcelJS.Worksheet): readonly (readonly CellValue[])[] {
  const rows: CellValue[][] = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const columnCount = Math.max(10, row.cellCount);
    const values: CellValue[] = [];
    for (let column = 1; column <= columnCount; column += 1) {
      values.push(unwrapCellValue(
        row.getCell(column).value,
        `${worksheet.name}!${row.getCell(column).address}`,
      ));
    }
    rows.push(values);
  }
  return rows;
}

const WORKBOOK_HEADERS = [
  '№',
  'ПІП',
  'Н/н',
  'Найменування',
  '№ книги',
  'Од.виміру',
  'Ціна, грн.',
  'Кількість',
  'Сума,грн.',
] as const;

function isWorkbookSection(row: readonly CellValue[]): boolean {
  const section = sourceText(row[0]);
  return section !== '' && section === sourceText(row[9]);
}

function assertWorkbookHeader(
  row: readonly CellValue[],
  rowNumber: number,
  section: string,
): void {
  for (const [index, expected] of WORKBOOK_HEADERS.entries()) {
    if (sourceText(row[index]) !== expected) {
      const column = String.fromCharCode('A'.charCodeAt(0) + index);
      throw new Error(
        `Рядок ${rowNumber} аркуша «V1» має некоректний заголовок ${column}: очікується «${expected}»`,
      );
    }
  }
  if (sourceText(row[9]) !== section) {
    throw new Error(
      `Колонка J рядка ${rowNumber} аркуша «V1» має містити поточну секцію «${section}»`,
    );
  }
}

function validateWorkbookStructure(rows: readonly (readonly CellValue[])[]): void {
  let sectionCount = 0;
  const validatedHeaderRows = new Set<number>();
  let currentSection: string | null = null;

  for (const [index, row] of rows.entries()) {
    if (isWorkbookSection(row)) {
      currentSection = sourceText(row[0]);
      sectionCount += 1;
      const header = rows[index + 1];
      if (header === undefined) {
        throw new Error(
          `Після секції «${currentSection}» немає заголовка колонок аркуша «V1»`,
        );
      }
      assertWorkbookHeader(header, index + 2, currentSection);
      validatedHeaderRows.add(index + 1);
      continue;
    }

    const looksLikeHeader = sourceText(row[0]) === WORKBOOK_HEADERS[0] ||
      sourceText(row[3]) === WORKBOOK_HEADERS[3];
    if (looksLikeHeader && !validatedHeaderRows.has(index)) {
      if (currentSection === null) {
        throw new Error(
          `Рядок ${index + 1} заголовка аркуша «V1» не належить секції`,
        );
      }
      assertWorkbookHeader(row, index + 1, currentSection);
    }
  }

  if (sectionCount === 0) {
    throw new Error(
      'На аркуші «V1» не знайдено структури секцій і колонок майна',
    );
  }
}

export async function readWorkbookMatrix(
  path: string,
): Promise<readonly (readonly CellValue[])[]> {
  const workbook = await loadExcelWorkbook(path, 'основну книгу Excel');
  const worksheet = workbook.getWorksheet('V1');
  if (worksheet === undefined) {
    throw new Error('В основній книзі Excel немає аркуша «V1»');
  }
  const rows = workbookMatrixOf(worksheet);
  validateWorkbookStructure(rows);
  return rows;
}

function isPriceHeader(price: CellValue, quantity: CellValue): boolean {
  if (typeof price !== 'string' || typeof quantity !== 'string') {
    return false;
  }
  return price.toLocaleLowerCase('uk-UA').includes('цін') &&
    /кільк|залиш/u.test(quantity.toLocaleLowerCase('uk-UA'));
}

function requiredPriceText(
  value: CellValue,
  rowNumber: number,
  field: string,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      `Рядок ${rowNumber} оборотної відомості має некоректне поле «${field}»`,
    );
  }
  return value.trim();
}

export async function readPriceRows(path: string): Promise<readonly PriceRow[]> {
  const workbook = await loadExcelWorkbook(path, 'оборотну відомість Excel');
  const worksheet = workbook.worksheets[0];
  if (worksheet === undefined) {
    throw new Error('В оборотній відомості Excel немає жодного аркуша');
  }

  const prices: PriceRow[] = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const person = unwrapCellValue(row.getCell(9).value, `${worksheet.name}!I${rowNumber}`);
    const name = unwrapCellValue(row.getCell(10).value, `${worksheet.name}!J${rowNumber}`);
    const unit = unwrapCellValue(row.getCell(12).value, `${worksheet.name}!L${rowNumber}`);
    const price = unwrapCellValue(row.getCell(13).value, `${worksheet.name}!M${rowNumber}`);
    const quantity = unwrapCellValue(row.getCell(20).value, `${worksheet.name}!T${rowNumber}`);

    if (isPriceHeader(price, quantity)) {
      continue;
    }
    const hasCandidateValues = [person, name, unit, price, quantity].some(
      (value) => value !== null && value !== undefined && sourceText(value) !== '',
    );
    if (!hasCandidateValues) {
      continue;
    }
    if (typeof quantity !== 'number') {
      const quantityIsPresent = quantity !== null && quantity !== undefined &&
        !(typeof quantity === 'string' && quantity.trim() === '');
      if (typeof price === 'number' || quantityIsPresent) {
        throw new Error(
          `Рядок ${rowNumber} оборотної відомості має некоректну кінцеву кількість`,
        );
      }
      continue;
    }
    if (!Number.isFinite(quantity)) {
      throw new Error(
        `Рядок ${rowNumber} оборотної відомості має некоректну кінцеву кількість`,
      );
    }
    if (quantity <= 0) {
      continue;
    }
    try {
      if (toMilli(quantity) <= 0) {
        throw new Error('not positive');
      }
    } catch {
      throw new Error(
        `Рядок ${rowNumber} оборотної відомості має неточну або небезпечну кінцеву кількість`,
      );
    }
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
      throw new Error(
        `Рядок ${rowNumber} оборотної відомості має некоректну ціну`,
      );
    }
    let priceMinor: number;
    try {
      priceMinor = toMinor(price);
    } catch {
      throw new Error(
        `Рядок ${rowNumber} оборотної відомості має неточну або небезпечну ціну`,
      );
    }
    prices.push({
      person: requiredPriceText(person, rowNumber, 'особа'),
      name: requiredPriceText(name, rowNumber, 'найменування'),
      unit: requiredPriceText(unit, rowNumber, 'одиниця виміру'),
      priceMinor,
      quantity,
    });
  }
  return prices;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseReportJson(source: string): readonly ReportLine[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('Файл рапорту не містить коректного JSON');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Рапорт має бути масивом рядків');
  }
  if (parsed.length === 0) {
    throw new Error('Рапорт не може бути порожнім');
  }
  return parsed.map((line, index) => {
    const rowNumber = index + 1;
    if (!isRecord(line)) {
      throw new Error(`Рядок ${rowNumber} рапорту має бути обʼєктом`);
    }
    const keys = Object.keys(line).sort();
    if (keys.join('\u0000') !== ['name', 'person', 'quantity'].join('\u0000')) {
      throw new Error(
        `Рядок ${rowNumber} рапорту має містити лише поля name, quantity, person`,
      );
    }
    if (
      typeof line.name !== 'string' || line.name.trim() === '' ||
      typeof line.person !== 'string' || line.person.trim() === ''
    ) {
      throw new Error(
        `Назва й особа в рядку ${rowNumber} рапорту мають бути непорожніми рядками`,
      );
    }
    if (
      typeof line.quantity !== 'number' ||
      !Number.isFinite(line.quantity) ||
      line.quantity <= 0
    ) {
      throw new Error(
        `Кількість у рядку ${rowNumber} рапорту має бути скінченною додатною`,
      );
    }
    try {
      toMilli(line.quantity);
    } catch {
      throw new Error(
        `Кількість у рядку ${rowNumber} рапорту має мати не більше трьох десяткових знаків і вміщуватися в безпечний числовий діапазон`,
      );
    }
    return {
      name: line.name,
      quantity: line.quantity,
      person: line.person,
    };
  });
}

export function readReportLines(path: string): readonly ReportLine[] {
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Не вдалося прочитати файл рапорту «${path}»`);
  }
  return parseReportJson(source);
}

export function derivePersonLocations(input: {
  readonly placements: readonly Placement[];
  readonly reportPeople: readonly string[];
}): ReadonlyMap<string, string> {
  const reportPeople = new Set(input.reportPeople);
  const sectionsByPerson = new Map<string, Set<string>>();
  for (const placement of input.placements) {
    if (placement.person === null || !reportPeople.has(placement.person)) {
      continue;
    }
    const sections = sectionsByPerson.get(placement.person) ?? new Set<string>();
    sections.add(placement.section);
    sectionsByPerson.set(placement.person, sections);
  }

  const personLocations = new Map<string, string>();
  for (const person of reportPeople) {
    const sections = [...(sectionsByPerson.get(person) ?? [])].sort((left, right) =>
      left.localeCompare(right, 'uk-UA', { sensitivity: 'variant' }));
    if (sections.length > 1) {
      throw new Error(
        `Особа рапорту «${person}» трапляється в кількох секціях: ${sections.join(', ')}`,
      );
    }
    if (sections.length === 1) {
      personLocations.set(person, sections[0]);
    }
  }
  return personLocations;
}

export type MigrationRunOutcome =
  | {
      readonly kind: 'DRY_RUN';
      readonly migrationReportPath: string;
    }
  | {
      readonly kind: 'COMPLETED';
      readonly migrationReportPath: string;
      readonly outputPath: string;
      readonly cardCount: number;
      readonly operationCount: number;
      readonly skippedRowCount: number;
    };

export type MigrationRuntime = {
  readonly migrationReportPath: string;
  readonly temporaryRoot: string;
  readonly openDatabase: (path: string) => BetterSqlite3.Database;
  readonly actualTotals: typeof readActualTotals;
  readonly assertDatabaseIntegrity: typeof checkDatabaseIntegrity;
  readonly random: () => number;
  readonly now: () => Date;
  readonly beforeAuditWrite: () => void;
  readonly beforeSeal: () => void;
};

function defaultRuntime(): MigrationRuntime {
  return {
    migrationReportPath: resolve('migration-report.md'),
    temporaryRoot: tmpdir(),
    openDatabase: (path) => new BetterSqlite3(path),
    actualTotals: readActualTotals,
    assertDatabaseIntegrity: checkDatabaseIntegrity,
    random: Math.random,
    now: () => new Date(),
    beforeAuditWrite: () => undefined,
    beforeSeal: () => undefined,
  };
}

function writeMigrationReport(path: string, markdown: string): void {
  const contents = Buffer.from(markdown, 'utf8');
  let descriptor: number | null = null;
  try {
    descriptor = openSync(path, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw new Error('Не вдалося створити файл звіту міграції');
    }
    let existing: Buffer;
    try {
      existing = readFileSync(path);
    } catch {
      throw new Error(
        'Файл звіту міграції вже існує, але його не вдалося прочитати; виберіть інший шлях',
      );
    }
    if (existing.equals(contents)) {
      return;
    }
    throw new Error(
      'Файл звіту міграції вже існує з іншим вмістом; виберіть інший шлях',
    );
  }

  try {
    writeFileSync(descriptor, contents);
    fsyncSync(descriptor);
    closeSync(descriptor);
    descriptor = null;
  } catch {
    if (descriptor !== null) {
      try {
        closeSync(descriptor);
      } catch {
        // Never unlink a write-once file through a path that may have changed.
      }
    }
    throw new Error(
      'Не вдалося повністю записати звіт міграції; новий неповний файл міг залишитися',
    );
  }
}

type MigrationPathIdentity = {
  readonly canonicalPath: string;
  readonly fileIdentity: string | null;
};

const plannedPathCollator = new Intl.Collator('und', {
  usage: 'search',
  sensitivity: 'base',
});

function isAbsentPathError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function canonicalPath(path: string, kind: string): string {
  let existingAncestor = resolve(path);
  const missingSegments: string[] = [];
  for (;;) {
    try {
      return resolve(
        realpathSync.native(existingAncestor),
        ...missingSegments.reverse(),
      );
    } catch (error) {
      if (!isAbsentPathError(error)) {
        throw new Error(`Не вдалося перевірити ${kind}`);
      }
      const parent = dirname(existingAncestor);
      if (parent === existingAncestor) {
        throw new Error(`Не вдалося перевірити ${kind}`);
      }
      missingSegments.push(basename(existingAncestor));
      existingAncestor = parent;
    }
  }
}

function inspectMigrationPath(path: string, kind: string): MigrationPathIdentity {
  const absolutePath = resolve(path);
  let fileIdentity: string | null = null;
  try {
    const stats = statSync(absolutePath, { bigint: true });
    fileIdentity = `${stats.dev}:${stats.ino}`;
  } catch (error) {
    if (!isAbsentPathError(error)) {
      throw new Error(`Не вдалося перевірити ${kind}`);
    }
  }
  return {
    canonicalPath: canonicalPath(absolutePath, kind),
    fileIdentity,
  };
}

function sameMigrationPath(
  left: MigrationPathIdentity,
  right: MigrationPathIdentity,
): boolean {
  const leftPlannedPath = left.canonicalPath.normalize('NFC');
  const rightPlannedPath = right.canonicalPath.normalize('NFC');
  return plannedPathCollator.compare(leftPlannedPath, rightPlannedPath) === 0 ||
    (left.fileIdentity !== null && left.fileIdentity === right.fileIdentity);
}

function validateOutputPaths(
  options: MigrationOptions,
  migrationReportPath: string,
): void {
  const sources = [
    inspectMigrationPath(options.workbook, 'шлях основної книги'),
    inspectMigrationPath(options.report, 'шлях JSON-рапорту'),
    inspectMigrationPath(options.prices, 'шлях оборотної відомості'),
  ];
  const output = inspectMigrationPath(options.out, 'шлях вихідної копії');
  const migrationReport = inspectMigrationPath(
    migrationReportPath,
    'шлях звіту міграції',
  );
  if (sources.some((source) => sameMigrationPath(source, output))) {
    throw new Error('Шлях вихідної копії не може збігатися зі шляхом джерела');
  }
  if (sources.some((source) => sameMigrationPath(source, migrationReport))) {
    throw new Error('Шлях звіту міграції не може збігатися зі шляхом джерела');
  }
  if (sameMigrationPath(output, migrationReport)) {
    throw new Error('Шляхи звіту міграції й вихідної копії мають відрізнятися');
  }
}

function assertOutputPathIsNew(path: string): void {
  let exists = false;
  try {
    lstatSync(path);
    exists = true;
  } catch (error) {
    if (!isAbsentPathError(error)) {
      throw new Error('Не вдалося перевірити шлях вихідної копії');
    }
  }
  if (exists) {
    throw new Error(
      'Вихідний файл резервної копії вже існує; виберіть інший шлях',
    );
  }
}

function localCalendarDate(date: Date): string {
  if (!Number.isFinite(date.getTime())) {
    throw new Error('Годинник міграції повернув некоректну дату');
  }
  const year = date.getFullYear();
  if (year < 1 || year > 9999) {
    throw new Error('Годинник міграції повернув некоректну дату');
  }
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${month}-${day}`;
}

function allocatedReport(
  priced: readonly PricedReportLine[],
): readonly ReportPlacement[] {
  return allocateReportSheets(priced).map((entry, index) => ({
    line: priced[index],
    sheet: entry.sheet,
    alreadyPlaced: entry.alreadyPlaced,
  }));
}

function mismatchMessage(mismatches: readonly TotalMismatch[]): string {
  return `Підсумки міграції не збіглися: ${mismatches.map((mismatch) =>
    `${mismatch.section} — кількість ${mismatch.expectedQuantityMilli} / ${mismatch.actualQuantityMilli}, ` +
    `вартість ${mismatch.expectedValueMinor} / ${mismatch.actualValueMinor} коп.`
  ).join('; ')}`;
}

function createTemporaryDatabaseWorkspace(root: string): {
  readonly databasePath: string;
  readonly cleanup: () => void;
} {
  let directory: string;
  try {
    directory = mkdtempSync(join(root, 'property-accounting-migration-'));
  } catch {
    throw new Error('Не вдалося створити приватний тимчасовий каталог міграції');
  }
  return {
    databasePath: join(directory, 'migration.sqlite'),
    cleanup: () => {
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        throw new Error('Не вдалося прибрати тимчасову базу міграції');
      }
    },
  };
}

export async function runMigration(
  options: MigrationOptions,
  overrides: Partial<MigrationRuntime> = {},
): Promise<MigrationRunOutcome> {
  const runtime: MigrationRuntime = { ...defaultRuntime(), ...overrides };
  validateOutputPaths(options, runtime.migrationReportPath);
  assertOutputPathIsNew(options.out);
  const operationDate = localCalendarDate(runtime.now());

  const workbookMatrix = await readWorkbookMatrix(options.workbook);
  const reportLines = readReportLines(options.report);
  const priceRows = await readPriceRows(options.prices);

  let workbookRows: ReturnType<typeof parseWorkbookRows>;
  try {
    workbookRows = parseWorkbookRows(workbookMatrix);
  } catch (error) {
    throw new Error(`Не вдалося розібрати аркуш «V1»: ${errorMessage(error)}`);
  }
  if (workbookRows.length === 0) {
    throw new Error('Аркуш «V1» не містить жодного рядка майна');
  }

  const reconciled = reconcileWorkbook(workbookRows);
  const cards = assignGeneratedNumbers(reconciled.cards);
  const pricePeople = [...new Set(priceRows.map((price) => price.person))];
  const resolvedReport = reportLines.map((line) => ({
    ...line,
    person: resolvePersonFullName(line.person, pricePeople),
  }));
  const personLocations = derivePersonLocations({
    placements: reconciled.placements,
    reportPeople: resolvedReport.map((line) => line.person),
  });
  const { priced, unmatched } = matchReportToPrices(
    resolvedReport,
    priceRows,
  );
  const report = allocatedReport(priced);
  const totals = expectedMigrationTotals({
    workbookRows,
    placements: reconciled.placements,
    report,
    personLocations,
  });
  const migrationReportMarkdown = renderMigrationReport({
    notes: reconciled.notes,
    cards,
    unmatchedReportLines: unmatched,
    totals,
  });
  runtime.beforeAuditWrite();
  writeMigrationReport(runtime.migrationReportPath, migrationReportMarkdown);
  validateOutputPaths(options, runtime.migrationReportPath);

  if (!options.confirm) {
    return {
      kind: 'DRY_RUN',
      migrationReportPath: runtime.migrationReportPath,
    };
  }
  if (unmatched.length > 0) {
    throw new Error(
      `Не знайдено ціни для ${unmatched.length} позиції рапорту; виправте звіт міграції перед підтвердженням`,
    );
  }

  const temporary = createTemporaryDatabaseWorkspace(runtime.temporaryRoot);
  try {
    let sqlite: BetterSqlite3.Database | undefined;
    let outcome: Awaited<ReturnType<typeof buildDatabase>>;
    try {
      sqlite = runtime.openDatabase(temporary.databasePath);
      sqlite.pragma('foreign_keys = ON');
      createSchema(sqlite);

      const services = createMigrationServices(sqlite);
      const ids = await seedConfiguration(services, MIGRATION_SEED);
      outcome = await buildDatabase(services, ids, {
        cards,
        placements: reconciled.placements,
        report,
        personLocations,
        reportDocumentNumber: generateReportNumber(runtime.random),
        reportDocumentDate: '2026-08-07',
        operationDate,
      });

      const mismatches = compareTotals(totals, runtime.actualTotals(sqlite));
      if (mismatches.length > 0) {
        throw new Error(mismatchMessage(mismatches));
      }
      await runtime.assertDatabaseIntegrity(sqlite);
    } finally {
      if (sqlite?.open === true) {
        sqlite.close();
      }
    }

    runtime.beforeSeal();
    writeSealedDatabase({
      databasePath: temporary.databasePath,
      outputPath: options.out,
    });
    return {
      kind: 'COMPLETED',
      migrationReportPath: runtime.migrationReportPath,
      outputPath: options.out,
      cardCount: outcome.cardIds.size,
      operationCount: outcome.operationCount,
      skippedRowCount: outcome.skippedRows.length,
    };
  } finally {
    temporary.cleanup();
  }
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const outcome = await runMigration(readOptions(argv));
  if (outcome.kind === 'DRY_RUN') {
    console.log(
      `Звіт записано в ${outcome.migrationReportPath}. Перевір його й запусти знову з --confirm.`,
    );
    return;
  }
  console.log(
    `Готово: карток ${outcome.cardCount}, операцій ${outcome.operationCount}, ` +
      `рядків без кількості ${outcome.skippedRowCount}. Копія: ${outcome.outputPath}`,
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  void main().catch((error: unknown) => {
    console.error(`Помилка міграції: ${errorMessage(error)}`);
    process.exitCode = 1;
  });
}
