import { spawnSync } from 'node:child_process';
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { parseWorkbookRows } from '../../tools/excel-migration/parse-workbook';
import {
  derivePersonLocations,
  parseReportJson,
  readOptions,
  readPriceRows,
  readWorkbookMatrix,
  runMigration,
} from '../../tools/excel-migration/run';

const temporaryDirectories: string[] = [];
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

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'excel-migration-run-test-'));
  temporaryDirectories.push(directory);
  return directory;
}

type SourceFixture = {
  readonly options: ReturnType<typeof readOptions>;
  readonly migrationReportPath: string;
  readonly temporaryRoot: string;
};

async function writeSourceFixture(input: {
  readonly confirm: boolean;
  readonly reportName?: string;
}): Promise<SourceFixture> {
  const directory = temporaryDirectory();
  const workbookPath = join(directory, 'main.xlsx');
  const reportPath = join(directory, 'report.json');
  const pricesPath = join(directory, 'prices.xlsx');
  const outputPath = join(directory, 'migration.pabak');
  const migrationReportPath = join(directory, 'migration-report.md');
  const temporaryRoot = join(directory, 'temporary');
  mkdirSync(temporaryRoot);

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('V1');
  worksheet.addRow(['СЕКЦІЯ', null, null, null, null, null, null, null, null, 'СЕКЦІЯ']);
  worksheet.addRow([...WORKBOOK_HEADERS, 'СЕКЦІЯ']);
  worksheet.addRow([1, 'Особа Один', 123, 'Основний комплект', '№ 1 (арк. 1)', 'шт.', 10, 1, 10]);
  await workbook.xlsx.writeFile(workbookPath);

  writeFileSync(reportPath, JSON.stringify([{
    name: input.reportName ?? 'Новий комплект',
    quantity: 2,
    person: 'Особа',
  }]));

  const prices = new ExcelJS.Workbook();
  const priceSheet = prices.addWorksheet('Відомість');
  priceSheet.getCell('I1').value = 'Особа Один';
  priceSheet.getCell('J1').value = 'Новий комплект';
  priceSheet.getCell('L1').value = 'шт.';
  priceSheet.getCell('M1').value = 20;
  priceSheet.getCell('T1').value = 2;
  await prices.xlsx.writeFile(pricesPath);

  return {
    options: readOptions([
      '--workbook', workbookPath,
      '--report', reportPath,
      '--prices', pricesPath,
      '--out', outputPath,
      ...(input.confirm ? ['--confirm'] : []),
    ]),
    migrationReportPath,
    temporaryRoot,
  };
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('CLI міграції Excel', () => {
  it('імпорт модуля не запускає CLI', () => {
    const imported = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '--eval',
        "await import('./tools/excel-migration/run.ts'); process.stdout.write('імпортовано')",
      ],
      { cwd: process.cwd(), encoding: 'utf8' },
    );

    expect(imported.status).toBe(0);
    expect(imported.stdout).toBe('імпортовано');
    expect(imported.stderr).toBe('');
  });

  it('читає всі обовʼязкові шляхи й явне підтвердження', () => {
    expect(readOptions([
      '--workbook',
      'main.xlsx',
      '--report',
      'report.json',
      '--prices',
      'prices.xlsx',
      '--out',
      'migration.pabak',
      '--confirm',
    ])).toEqual({
      workbook: 'main.xlsx',
      report: 'report.json',
      prices: 'prices.xlsx',
      out: 'migration.pabak',
      confirm: true,
    });
  });

  it.each(['workbook', 'report', 'prices', 'out'] as const)(
    'відхиляє відсутній обовʼязковий аргумент --%s',
    (missing) => {
      const values = {
        workbook: 'main.xlsx',
        report: 'report.json',
        prices: 'prices.xlsx',
        out: 'migration.pabak',
      };
      const argv = Object.entries(values)
        .filter(([key]) => key !== missing)
        .flatMap(([key, value]) => [`--${key}`, value]);

      expect(() => readOptions(argv)).toThrow(
        `Не вказано обовʼязковий аргумент --${missing}`,
      );
    },
  );

  it('називає помилку синтаксису аргументів українською', () => {
    expect(() => readOptions(['--unknown'])).toThrow(
      'Некоректні аргументи командного рядка',
    );
  });

  it('друкує одну стислу українську помилку без стека', () => {
    const failed = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'tools/excel-migration/run.ts'],
      { cwd: process.cwd(), encoding: 'utf8' },
    );

    expect(failed.status).toBe(1);
    expect(failed.stdout).toBe('');
    expect(failed.stderr).toBe(
      'Помилка міграції: Не вказано обовʼязковий аргумент --workbook\n',
    );
  });
});

describe('джерела міграції Excel', () => {
  it('перевіряє JSON рапорту як непорожній перелік точних рядків', () => {
    expect(parseReportJson(JSON.stringify([
      { name: 'Комплект', quantity: 1.25, person: 'Особа' },
    ]))).toEqual([
      { name: 'Комплект', quantity: 1.25, person: 'Особа' },
    ]);
  });

  it.each([
    { json: '[]', error: 'не може бути порожнім' },
    {
      json: JSON.stringify([{ name: ' ', quantity: 1, person: 'Особа' }]),
      error: 'непорожніми рядками',
    },
    {
      json: JSON.stringify([{ name: 'Комплект', quantity: 0, person: 'Особа' }]),
      error: 'скінченною додатною',
    },
    {
      json: JSON.stringify([{ name: 'Комплект', quantity: 1.0001, person: 'Особа' }]),
      error: 'не більше трьох десяткових знаків',
    },
    {
      json: JSON.stringify([{ name: 'Комплект', quantity: 1, person: 'Особа', extra: true }]),
      error: 'лише поля name, quantity, person',
    },
  ])('відхиляє некоректний рапорт: $error', ({ json, error }) => {
    expect(() => parseReportJson(json)).toThrow(error);
  });

  it('читає точний аркуш V1 у нуль-базовані масиви й розгортає результат формули', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('V1');
    worksheet.addRow(['СЕКЦІЯ', null, null, null, null, null, null, null, null, 'СЕКЦІЯ']);
    worksheet.addRow([...WORKBOOK_HEADERS, 'СЕКЦІЯ']);
    worksheet.addRow([1, 'Особа Один', null, 'Комплект', '№ 5 (арк. 75)', 'шт.', 10, 1, 10]);
    worksheet.getCell('C3').value = { formula: '100+23', result: 123 };
    await workbook.xlsx.writeFile(path);

    const matrix = await readWorkbookMatrix(path);

    expect(matrix[2][2]).toBe(123);
    expect(matrix[2][3]).toBe('Комплект');
    expect(parseWorkbookRows(matrix)[0]).toMatchObject({
      inventoryNumber: '123',
      inventoryNumberWasNumeric: true,
    });
  });

  it('відхиляє основну книгу без аркуша V1', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Інший');
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow('аркуша «V1»');
  });

  it('відхиляє V1 без обовʼязкової структури секцій і колонок', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('V1').addRow(['довільний текст']);
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow(
      'не знайдено структури секцій і колонок',
    );
  });

  it('перевіряє повний заголовок кожної секції V1', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('V1');
    worksheet.addRow(['СЕКЦІЯ 1', null, null, null, null, null, null, null, null, 'СЕКЦІЯ 1']);
    worksheet.addRow([...WORKBOOK_HEADERS, 'СЕКЦІЯ 1']);
    worksheet.addRow([1, 'Особа Один', 123, 'Комплект 1', '№ 5 (арк. 1)', 'шт.', 10, 1, 10]);
    worksheet.addRow(['СЕКЦІЯ 2', null, null, null, null, null, null, null, null, 'СЕКЦІЯ 2']);
    worksheet.addRow([...WORKBOOK_HEADERS.slice(0, 8), null, 'СЕКЦІЯ 2']);
    worksheet.addRow([2, 'Особа Два', 124, 'Комплект 2', '№ 5 (арк. 2)', 'шт.', 20, 1, 20]);
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow(
      'Рядок 5 аркуша «V1» має некоректний заголовок I',
    );
  });

  it('відхиляє V1 із переставленими заголовками ціни та кількості', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('V1');
    worksheet.addRow(['СЕКЦІЯ', null, null, null, null, null, null, null, null, 'СЕКЦІЯ']);
    worksheet.addRow([
      ...WORKBOOK_HEADERS.slice(0, 6),
      'Кількість',
      'Ціна, грн.',
      WORKBOOK_HEADERS[8],
      'СЕКЦІЯ',
    ]);
    worksheet.addRow([1, 'Особа Один', 123, 'Комплект', '№ 5 (арк. 1)', 'шт.', 10, 1, 10]);
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow(
      'Рядок 2 аркуша «V1» має некоректний заголовок G',
    );
  });

  it('вимагає в колонці J заголовка поточну секцію V1', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('V1');
    worksheet.addRow(['СЕКЦІЯ', null, null, null, null, null, null, null, null, 'СЕКЦІЯ']);
    worksheet.addRow([...WORKBOOK_HEADERS, 'ІНША СЕКЦІЯ']);
    worksheet.addRow([1, 'Особа Один', 123, 'Комплект', '№ 5 (арк. 1)', 'шт.', 10, 1, 10]);
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow(
      'Колонка J рядка 2 аркуша «V1» має містити поточну секцію «СЕКЦІЯ»',
    );
  });

  it('відхиляє формулу V1 без збереженого результату', async () => {
    const path = join(temporaryDirectory(), 'main.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('V1');
    worksheet.addRow(['СЕКЦІЯ', null, null, null, null, null, null, null, null, 'СЕКЦІЯ']);
    worksheet.addRow([...WORKBOOK_HEADERS, 'СЕКЦІЯ']);
    worksheet.addRow([1, 'Особа Один', null, 'Комплект']);
    worksheet.getCell('C3').value = { formula: '100+23' };
    await workbook.xlsx.writeFile(path);

    await expect(readWorkbookMatrix(path)).rejects.toThrow(
      'Формула в комірці V1!C3 не має збереженого результату',
    );
  });

  it('читає точні колонки оборотної відомості й точну ціну з результату формули', async () => {
    const path = join(temporaryDirectory(), 'prices.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Відомість');
    worksheet.getCell('I1').value = 'Особа';
    worksheet.getCell('J1').value = 'Найменування';
    worksheet.getCell('L1').value = 'Одиниця';
    worksheet.getCell('M1').value = 'Ціна';
    worksheet.getCell('T1').value = 'Кінцева кількість';
    worksheet.getCell('I2').value = 'Особа Один';
    worksheet.getCell('J2').value = 'Комплект';
    worksheet.getCell('L2').value = 'шт.';
    worksheet.getCell('M2').value = { formula: '60+2.44', result: 62.44 };
    worksheet.getCell('T2').value = 1.5;
    worksheet.getCell('I3').value = 'Особа Два';
    worksheet.getCell('J3').value = 'Нульовий залишок';
    worksheet.getCell('L3').value = 'шт.';
    worksheet.getCell('M3').value = 10;
    worksheet.getCell('T3').value = 0;
    await workbook.xlsx.writeFile(path);

    await expect(readPriceRows(path)).resolves.toEqual([{
      person: 'Особа Один',
      name: 'Комплект',
      unit: 'шт.',
      priceMinor: 6244,
      quantity: 1.5,
    }]);
  });

  it('не перетворює мовчки текстову ціну додатного рядка відомості', async () => {
    const path = join(temporaryDirectory(), 'prices.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Відомість');
    worksheet.getCell('I2').value = 'Особа Один';
    worksheet.getCell('J2').value = 'Комплект';
    worksheet.getCell('L2').value = 'шт.';
    worksheet.getCell('M2').value = '62.44';
    worksheet.getCell('T2').value = 1;
    await workbook.xlsx.writeFile(path);

    await expect(readPriceRows(path)).rejects.toThrow(
      'Рядок 2 оборотної відомості має некоректну ціну',
    );
  });

  it('не округлює зайву точність ціни додатного рядка відомості', async () => {
    const path = join(temporaryDirectory(), 'prices.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Відомість');
    worksheet.getCell('I2').value = 'Особа Один';
    worksheet.getCell('J2').value = 'Комплект';
    worksheet.getCell('L2').value = 'шт.';
    worksheet.getCell('M2').value = 62.441;
    worksheet.getCell('T2').value = 1;
    await workbook.xlsx.writeFile(path);

    await expect(readPriceRows(path)).rejects.toThrow(
      'Рядок 2 оборотної відомості має неточну або небезпечну ціну',
    );
  });

  it('відхиляє додатний рядок відомості без обовʼязкової особи', async () => {
    const path = join(temporaryDirectory(), 'prices.xlsx');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Відомість');
    worksheet.getCell('J2').value = 'Комплект';
    worksheet.getCell('L2').value = 'шт.';
    worksheet.getCell('M2').value = 62.44;
    worksheet.getCell('T2').value = 1;
    await workbook.xlsx.writeFile(path);

    await expect(readPriceRows(path)).rejects.toThrow(
      'Рядок 2 оборотної відомості має некоректне поле «особа»',
    );
  });
});

describe('місця відповідальних осіб рапорту', () => {
  it('виводить єдину секцію відомої особи й не вигадує секцію відсутній', () => {
    expect(derivePersonLocations({
      placements: [{
        row: 1,
        cardKey: 'card-1',
        section: 'СЕКЦІЯ',
        person: 'Особа Один',
        quantityMilli: 1000,
      }],
      reportPeople: ['Особа Один', 'Особа Нова'],
    })).toEqual(new Map([['Особа Один', 'СЕКЦІЯ']]));
  });

  it('відхиляє особу рапорту, яка трапляється у кількох секціях', () => {
    expect(() => derivePersonLocations({
      placements: [
        { row: 1, cardKey: 'card-1', section: 'А', person: 'Особа Один', quantityMilli: 1000 },
        { row: 2, cardKey: 'card-2', section: 'Б', person: 'Особа Один', quantityMilli: 1000 },
      ],
      reportPeople: ['Особа Один'],
    })).toThrow('Особа рапорту «Особа Один» трапляється в кількох секціях: А, Б');
  });
});

describe('оркестрація міграції Excel', () => {
  it('не дозволяє вихідній копії перезаписати джерело', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceBefore = readFileSync(fixture.options.workbook);

    await expect(runMigration({
      ...fixture.options,
      out: fixture.options.workbook,
    }, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
    })).rejects.toThrow(
      'Шлях вихідної копії не може збігатися зі шляхом джерела',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBefore);
    expect(existsSync(fixture.migrationReportPath)).toBe(false);
  });

  it('не дозволяє звіту міграції перезаписати JSON рапорту', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const sourceBefore = readFileSync(fixture.options.report);

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.options.report,
      temporaryRoot: fixture.temporaryRoot,
    })).rejects.toThrow(
      'Шлях звіту міграції не може збігатися зі шляхом джерела',
    );

    expect(readFileSync(fixture.options.report)).toEqual(sourceBefore);
  });

  it('відхиляє наявний --out до читання джерел, аудиту й бази', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const existingOutput = Buffer.from('наявний контейнер');
    writeFileSync(fixture.options.out, existingOutput);
    writeFileSync(fixture.options.workbook, 'не книга Excel');
    const outputIdentity = lstatSync(fixture.options.out, { bigint: true }).ino;
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Вихідний файл резервної копії вже існує; виберіть інший шлях',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(readFileSync(fixture.options.out)).toEqual(existingOutput);
    expect(lstatSync(fixture.options.out, { bigint: true }).ino).toBe(outputIdentity);
    expect(existsSync(fixture.migrationReportPath)).toBe(false);
    expect(databaseOpened).toBe(false);
  });

  it('не змінює наявний audit з іншим вмістом', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const existingAudit = Buffer.from('# Інший аудит\n');
    writeFileSync(fixture.migrationReportPath, existingAudit);
    const auditIdentity = lstatSync(fixture.migrationReportPath, { bigint: true }).ino;
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Файл звіту міграції вже існує з іншим вмістом; виберіть інший шлях',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(readFileSync(fixture.migrationReportPath)).toEqual(existingAudit);
    expect(lstatSync(fixture.migrationReportPath, { bigint: true }).ino).toBe(auditIdentity);
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(databaseOpened).toBe(false);
  });

  it('повторно використовує ідентичний audit без заміни перед confirm', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const runtime = {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      random: () => 0.1234,
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    };

    await runMigration(fixture.options, runtime);
    const auditBefore = readFileSync(fixture.migrationReportPath);
    const auditIdentity = lstatSync(fixture.migrationReportPath, { bigint: true }).ino;

    const outcome = await runMigration({ ...fixture.options, confirm: true }, runtime);

    expect(outcome.kind).toBe('COMPLETED');
    expect(readFileSync(fixture.migrationReportPath)).toEqual(auditBefore);
    expect(lstatSync(fixture.migrationReportPath, { bigint: true }).ino).toBe(auditIdentity);
    expect(decodeBackupContainer(readFileSync(fixture.options.out), {
      schemaStamp: SCHEMA_STAMP,
    }).ok).toBe(true);
  });

  it('не переходить за final symlink аудиту, створеним після preflight', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      beforeAuditWrite: () => {
        symlinkSync(fixture.options.report, fixture.migrationReportPath);
      },
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Файл звіту міграції вже існує з іншим вмістом; виберіть інший шлях',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(lstatSync(fixture.migrationReportPath).isSymbolicLink()).toBe(true);
    expect(databaseOpened).toBe(false);
  });

  it('не перезаписує джерело після заміни батька audit перед записом', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const sourceDirectory = dirname(fixture.options.workbook);
    const auditParent = join(sourceDirectory, 'audit-parent');
    mkdirSync(auditParent);
    const migrationReportPath = join(auditParent, 'main.xlsx');
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      beforeAuditWrite: () => {
        rmSync(auditParent, { recursive: true, force: true });
        symlinkSync(sourceDirectory, auditParent, 'dir');
      },
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Файл звіту міграції вже існує з іншим вмістом; виберіть інший шлях',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(readFileSync(migrationReportPath)).toEqual(sourceBytes.workbook);
    expect(databaseOpened).toBe(false);
  });

  it('не дозволяє виходу через symlink-батька перезаписати основну книгу', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceDirectory = dirname(fixture.options.workbook);
    const aliasDirectory = join(sourceDirectory, 'alias');
    symlinkSync(sourceDirectory, aliasDirectory, 'dir');
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: join(aliasDirectory, 'main.xlsx'),
    }, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шлях вихідної копії не може збігатися зі шляхом джерела',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(existsSync(fixture.migrationReportPath)).toBe(false);
    expect(databaseOpened).toBe(false);
  });

  it('не дозволяє звіту й виходу збігтися через symlink-батька', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceDirectory = dirname(fixture.options.workbook);
    const aliasDirectory = join(sourceDirectory, 'alias');
    symlinkSync(sourceDirectory, aliasDirectory, 'dir');
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: join(aliasDirectory, 'migration.pabak'),
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шляхи звіту міграції й вихідної копії мають відрізнятися',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(databaseOpened).toBe(false);
  });

  it.each([
    {
      caseName: 'регістром символів',
      outputName: 'migration.pabak',
      reportName: 'MIGRATION.PABAK',
    },
    {
      caseName: 'формою Unicode NFC/NFD',
      outputName: 'migration-é.pabak',
      reportName: 'migration-e\u0301.pabak',
    },
  ])('не дозволяє ще неіснуючим звіту й виходу відрізнятися лише $caseName', async ({
    outputName,
    reportName,
  }) => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceDirectory = dirname(fixture.options.workbook);
    const outputPath = join(sourceDirectory, outputName);
    const reportPath = join(sourceDirectory, reportName);
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: outputPath,
    }, {
      migrationReportPath: reportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шляхи звіту міграції й вихідної копії мають відрізнятися',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(existsSync(outputPath)).toBe(false);
    expect(existsSync(reportPath)).toBe(false);
    expect(databaseOpened).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('не дозволяє planned paths із грецькими Σ та ς стати одним файлом', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceDirectory = dirname(fixture.options.workbook);
    const outputPath = join(sourceDirectory, 'migration-Σ.pabak');
    const reportPath = join(sourceDirectory, 'migration-ς.pabak');
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: outputPath,
    }, {
      migrationReportPath: reportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шляхи звіту міграції й вихідної копії мають відрізнятися',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(databaseOpened).toBe(false);
    for (const path of new Set([reportPath, outputPath])) {
      if (existsSync(path)) {
        const contents = readFileSync(path);
        expect(contents.toString('utf8')).toContain('# Звіт міграції');
        expect(contents.subarray(0, 2).toString('hex')).not.toBe('7b22');
      }
    }
  });

  it('повторно звіряє фізичні шляхи після atomic audit write', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    const outputPath = join(dirname(fixture.options.workbook), 'delayed-output.pabak');
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: outputPath,
    }, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      now: () => {
        symlinkSync(fixture.migrationReportPath, outputPath);
        return new Date('2026-09-15T12:00:00.000Z');
      },
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шляхи звіту міграції й вихідної копії мають відрізнятися',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(databaseOpened).toBe(false);
    const reportContents = readFileSync(fixture.migrationReportPath);
    expect(reportContents.toString('utf8')).toContain('# Звіт міграції');
    expect(reportContents.subarray(0, 2).toString('hex')).not.toBe('7b22');
    expect(readFileSync(outputPath)).toEqual(reportContents);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it.each([
    { caseName: 'основну книгу', targetName: 'main.xlsx' },
    { caseName: 'audit', targetName: 'migration-report.md' },
  ])('exclusive seal не перезаписує $caseName після пізньої заміни батька out', async ({
    targetName,
  }) => {
    const fixture = await writeSourceFixture({ confirm: true });
    const sourceDirectory = dirname(fixture.options.workbook);
    const outputParent = join(sourceDirectory, 'output-parent');
    mkdirSync(outputParent);
    const outputPath = join(outputParent, targetName);
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: outputPath,
    }, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      beforeSeal: () => {
        rmSync(outputParent, { recursive: true, force: true });
        symlinkSync(sourceDirectory, outputParent, 'dir');
      },
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
      random: () => 0.1234,
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    })).rejects.toThrow(
      'Вихідний файл резервної копії вже існує; виберіть інший шлях',
    );

    expect(databaseOpened).toBe(true);
    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    const audit = readFileSync(fixture.migrationReportPath);
    expect(audit.toString('utf8')).toContain('# Звіт міграції');
    expect(audit.subarray(0, 2).toString('hex')).not.toBe('7b22');
    expect(readFileSync(outputPath).subarray(0, 2).toString('hex')).not.toBe('7b22');
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('не дозволяє hardlink-виходу збігтися з джерелом за файловою ідентичністю', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const hardlinkOutput = join(dirname(fixture.options.workbook), 'prices-copy.pabak');
    linkSync(fixture.options.prices, hardlinkOutput);
    const sourceBytes = {
      workbook: readFileSync(fixture.options.workbook),
      report: readFileSync(fixture.options.report),
      prices: readFileSync(fixture.options.prices),
    };
    let databaseOpened = false;

    await expect(runMigration({
      ...fixture.options,
      out: hardlinkOutput,
    }, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow(
      'Шлях вихідної копії не може збігатися зі шляхом джерела',
    );

    expect(readFileSync(fixture.options.workbook)).toEqual(sourceBytes.workbook);
    expect(readFileSync(fixture.options.report)).toEqual(sourceBytes.report);
    expect(readFileSync(fixture.options.prices)).toEqual(sourceBytes.prices);
    expect(existsSync(fixture.migrationReportPath)).toBe(false);
    expect(databaseOpened).toBe(false);
  });

  it('dry-run записує аудит і зупиняється до створення бази', async () => {
    const fixture = await writeSourceFixture({ confirm: false });
    let databaseOpened = false;

    const outcome = await runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    });

    expect(outcome).toEqual({
      kind: 'DRY_RUN',
      migrationReportPath: fixture.migrationReportPath,
    });
    expect(readFileSync(fixture.migrationReportPath, 'utf8')).toContain(
      '# Звіт міграції',
    );
    expect(databaseOpened).toBe(false);
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('після підтвердження будує базу через справжні use cases і запечатує контейнер', async () => {
    const fixture = await writeSourceFixture({ confirm: true });

    const outcome = await runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      random: () => 0.1234,
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    });

    expect(outcome).toEqual({
      kind: 'COMPLETED',
      migrationReportPath: fixture.migrationReportPath,
      outputPath: fixture.options.out,
      cardCount: 2,
      operationCount: 2,
      skippedRowCount: 0,
    });
    const decoded = decodeBackupContainer(readFileSync(fixture.options.out), {
      schemaStamp: SCHEMA_STAMP,
    });
    expect(decoded.ok).toBe(true);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('передає в build локальну календарну дату Києва на межі UTC-доби', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const previousTimezone = process.env.TZ;
    process.env.TZ = 'Europe/Kyiv';
    try {
      await runMigration(fixture.options, {
        migrationReportPath: fixture.migrationReportPath,
        temporaryRoot: fixture.temporaryRoot,
        random: () => 0.1234,
        now: () => new Date('2026-09-14T21:30:00.000Z'),
      });
    } finally {
      if (previousTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTimezone;
      }
    }

    const decoded = decodeBackupContainer(readFileSync(fixture.options.out), {
      schemaStamp: SCHEMA_STAMP,
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) {
      throw new Error('Очікувалася валідна запечатана база');
    }
    const databasePath = join(temporaryDirectory(), 'decoded.sqlite');
    writeFileSync(databasePath, decoded.value.body);
    const sqlite = new BetterSqlite3(databasePath, { readonly: true });
    try {
      expect(sqlite.prepare(
        'SELECT DISTINCT operation_date AS operationDate FROM operations ORDER BY operation_date',
      ).all()).toEqual([{ operationDate: '2026-09-15' }]);
    } finally {
      sqlite.close();
    }
  });

  it('відхиляє некоректне значення годинника до запису аудиту й бази', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      now: () => new Date(Number.NaN),
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow('Годинник міграції повернув некоректну дату');

    expect(existsSync(fixture.migrationReportPath)).toBe(false);
    expect(databaseOpened).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('не створює базу з непідібраною ціною, але лишає позицію в аудиті', async () => {
    const fixture = await writeSourceFixture({
      confirm: true,
      reportName: 'Невідомий комплект',
    });
    let databaseOpened = false;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        databaseOpened = true;
        return new BetterSqlite3(path);
      },
    })).rejects.toThrow('Не знайдено ціни для 1 позиції рапорту');

    expect(databaseOpened).toBe(false);
    expect(readFileSync(fixture.migrationReportPath, 'utf8')).toContain(
      'Позиції рапорту без ціни (1)',
    );
    expect(readFileSync(fixture.migrationReportPath, 'utf8')).toContain(
      'Невідомий комплект',
    );
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it.each([
    {
      caseName: 'кількості',
      actualQuantityMilli: 2999,
      actualValueMinor: 5000,
      error: 'кількість 3000 / 2999, вартість 5000 / 5000 коп.',
    },
    {
      caseName: 'вартості',
      actualQuantityMilli: 3000,
      actualValueMinor: 4999,
      error: 'кількість 3000 / 3000, вартість 5000 / 4999 коп.',
    },
  ])('не запечатує базу за розбіжності $caseName та прибирає закриту SQLite', async ({
    actualQuantityMilli,
    actualValueMinor,
    error,
  }) => {
    const fixture = await writeSourceFixture({ confirm: true });
    let sqlite: BetterSqlite3.Database | undefined;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        sqlite = new BetterSqlite3(path);
        return sqlite;
      },
      actualTotals: () => [{
        section: 'СЕКЦІЯ',
        quantityMilli: actualQuantityMilli,
        valueMinor: actualValueMinor,
      }],
    })).rejects.toThrow(`Підсумки міграції не збіглися: СЕКЦІЯ — ${error}`);

    expect(sqlite?.open).toBe(false);
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('не запечатує базу після невдалої перевірки цілісності й прибирає SQLite', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    let sqlite: BetterSqlite3.Database | undefined;

    await expect(runMigration(fixture.options, {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path) => {
        sqlite = new BetterSqlite3(path);
        return sqlite;
      },
      assertDatabaseIntegrity: async () => {
        throw new Error('Перевірка цілісності не пройдена');
      },
    })).rejects.toThrow('Перевірка цілісності не пройдена');

    expect(sqlite?.open).toBe(false);
    expect(existsSync(fixture.options.out)).toBe(false);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });

  it('кожен підтверджений прогін використовує інший приватний шлях SQLite', async () => {
    const fixture = await writeSourceFixture({ confirm: true });
    const databasePaths: string[] = [];
    const runtime = {
      migrationReportPath: fixture.migrationReportPath,
      temporaryRoot: fixture.temporaryRoot,
      openDatabase: (path: string) => {
        databasePaths.push(path);
        return new BetterSqlite3(path);
      },
      random: () => 0.1234,
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    };

    await runMigration(fixture.options, runtime);
    await runMigration({
      ...fixture.options,
      out: join(dirname(fixture.options.out), 'migration-second.pabak'),
    }, runtime);

    expect(databasePaths).toHaveLength(2);
    expect(databasePaths[0]).not.toBe(databasePaths[1]);
    expect(databasePaths.every((path) => path.startsWith(fixture.temporaryRoot))).toBe(true);
    expect(databasePaths.every((path) => !existsSync(path))).toBe(true);
    expect(readdirSync(fixture.temporaryRoot)).toEqual([]);
  });
});
