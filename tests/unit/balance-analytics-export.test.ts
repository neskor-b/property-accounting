import { describe, expect, it, vi } from 'vitest';
import type {
  SpreadsheetCell,
  SpreadsheetTable,
  SpreadsheetWriter,
} from '../../src/application/export/spreadsheet';
import { BalanceAnalyticsExport } from '../../src/application/home/balance-analytics-export';
import type { HomeReader } from '../../src/application/home/ports';
import type { OperationReader } from '../../src/application/operations/ports';
import { err, ok } from '../../src/domain/result';
import type {
  HomeAnalyticsExportRequest,
  HomeDistributionDimension,
  HomeDistributionDto,
  HomeDistributionRowDto,
  HomeRelationshipChildDto,
  HomeRelationshipGroupDto,
  HomeRelationshipsRequest,
} from '../../src/shared/home/contract';

const now = () => new Date(2026, 9, 26, 14, 5);
const dimensions: readonly HomeDistributionDimension[] = [
  'SOURCE',
  'CATEGORY',
  'BOOK',
  'LOCATION',
  'PERSON',
  'SERVICE',
];

function row(key: string, name: string, valueMinor: number, positionCount: number) {
  return {
    key,
    name,
    referenceId: key,
    valueMinor,
    positionCount,
  } satisfies HomeDistributionRowDto;
}

function child(key: string, name: string, valueMinor: number, positionCount = 1) {
  return {
    key,
    name,
    referenceId: key,
    valueMinor,
    positionCount,
    isMissing: false,
  } satisfies HomeRelationshipChildDto;
}

function parent(
  key: string,
  name: string,
  figures: { valueMinor: number; positionCount: number },
  children: readonly HomeRelationshipChildDto[],
): HomeRelationshipGroupDto {
  return {
    key,
    name,
    referenceId: key,
    isMissing: false,
    relatedCount: children.length,
    children,
    ...figures,
  };
}

type Fixture = {
  readonly groups?: readonly HomeDistributionRowDto[];
  readonly relationships?: readonly HomeRelationshipGroupDto[];
  readonly positionCount?: number;
  readonly totalValueMinor?: number;
  readonly wasConsistent?: boolean;
};

function build(fixture: Fixture = {}) {
  const groups = fixture.groups ?? [row('a', 'Склад', 1000, 2)];
  const distributions: HomeDistributionDto[] = dimensions.map((dimension) => ({
    dimension,
    groups,
  }));
  const getRelationships = vi.fn(async (request: HomeRelationshipsRequest) =>
    ok({ ...request, groups: fixture.relationships ?? [] }),
  );
  const reader: Pick<HomeReader, 'getOverview' | 'getRelationships'> = {
    getOverview: async () =>
      ok({
        summary: {
          positionCount: fixture.positionCount ?? 2,
          totalValueMinor: fixture.totalValueMinor ?? 1000,
          locationCount: 1,
          responsiblePersonCount: 1,
        },
        distributions,
        quickActions: [],
      }),
    getRelationships,
  };
  const balances: Pick<OperationReader, 'checkBalances'> = {
    checkBalances: async () =>
      ok({ wasConsistent: fixture.wasConsistent ?? true, operationCount: 1, balanceCount: 1 }),
  };
  const tables: SpreadsheetTable[] = [];
  const write = vi.fn<SpreadsheetWriter['write']>(async ({ table }) => {
    tables.push(table);
    return ok(undefined);
  });
  const useCase = new BalanceAnalyticsExport(reader, balances, { write }, now);
  const chooseDestination = vi.fn<(suggestedFileName: string) => Promise<string | null>>(
    async () => '/tmp/out.xlsx',
  );
  const run = (request: HomeAnalyticsExportRequest) =>
    useCase.execute({ request, chooseDestination });
  return { run, write, tables, chooseDestination, getRelationships };
}

const distributionRequest = (
  dimension: HomeDistributionDimension,
  metric: 'VALUE' | 'POSITIONS' = 'VALUE',
): HomeAnalyticsExportRequest => ({ mode: 'DISTRIBUTION', dimension, metric });

const relationshipsRequest = (
  sort: 'RELATIONS' | 'POSITIONS' | 'VALUE' = 'RELATIONS',
): HomeAnalyticsExportRequest => ({
  mode: 'RELATIONSHIPS',
  primaryDimension: 'LOCATION',
  secondaryDimension: 'PERSON',
  sort,
});

const text = (value: string): SpreadsheetCell => ({ kind: 'TEXT', value });
const count = (value: number): SpreadsheetCell => ({ kind: 'COUNT', value });
const money = (minor: number): SpreadsheetCell => ({ kind: 'MONEY', minor });
const share = (part: number, whole: number): SpreadsheetCell => ({ kind: 'SHARE', part, whole });

function onlyTable(fixture: { tables: SpreadsheetTable[] }): SpreadsheetTable {
  const [table] = fixture.tables;
  if (table === undefined) throw new Error('nothing was written');
  return table;
}

describe('BalanceAnalyticsExport distribution', () => {
  it('distribution: writes every group in metric order with total row', async () => {
    const groups = Array.from({ length: 12 }, (_, index) =>
      row(`g${index}`, `Група ${String(index).padStart(2, '0')}`, (index + 1) * 100, 1),
    );
    const fixture = build({ groups, totalValueMinor: 7800, positionCount: 12 });

    const result = await fixture.run(distributionRequest('SOURCE'));

    expect(result).toEqual(ok({ status: 'CREATED', filePath: '/tmp/out.xlsx' }));
    const table = onlyTable(fixture);
    expect(table.sheetName).toBe('Розподіл');
    expect(table.rows).toHaveLength(13);
    expect(
      table.rows.slice(0, 12).map((entry) => (entry.cells[0] as { value: string }).value),
    ).toEqual([...groups].reverse().map((group) => group.name));
    expect(table.rows[0]?.cells).toEqual([
      text('Група 11'),
      count(1),
      money(1200),
      share(1200, 7800),
    ]);
    expect(table.rows[12]).toEqual({
      role: 'TOTAL',
      cells: [text('Усього'), count(12), money(7800), share(7800, 7800)],
    });
  });

  it('distribution: orders by positions when that metric is chosen', async () => {
    const fixture = build({
      groups: [row('a', 'Альфа', 900, 1), row('b', 'Бета', 100, 5)],
    });

    await fixture.run(distributionRequest('SOURCE', 'POSITIONS'));

    expect(onlyTable(fixture).rows.map((entry) => entry.cells[0])).toEqual([
      text('Бета'),
      text('Альфа'),
      text('Усього'),
    ]);
  });

  it('distribution: mutually exclusive dimension sums positions; overlapping leaves it empty and adds the note', async () => {
    const exclusive = build({ positionCount: 7 });
    await exclusive.run(distributionRequest('SOURCE'));
    const exclusiveRows = onlyTable(exclusive).rows;
    expect(exclusiveRows.at(-1)?.cells[1]).toEqual(count(7));
    expect(exclusiveRows.flatMap((entry) => entry.cells)).not.toContainEqual(
      text('Одна позиція може входити до кількох груп'),
    );

    const overlapping = build({ positionCount: 7 });
    await overlapping.run(distributionRequest('PERSON'));
    const overlappingRows = onlyTable(overlapping).rows;
    const totalRow = overlappingRows.find((entry) => entry.role === 'TOTAL');
    expect(totalRow?.cells[1]).toEqual(text(''));
    expect(overlappingRows.at(-1)).toEqual({
      cells: [text('Одна позиція може входити до кількох груп')],
    });
  });

  it('zero total value: every share is «—» input with whole 0 and nothing divides by zero', async () => {
    const fixture = build({
      groups: [row('a', 'Безкоштовне', 0, 3), row('b', 'Інше', 0, 1)],
      totalValueMinor: 0,
      positionCount: 4,
    });

    const result = await fixture.run(distributionRequest('SOURCE'));

    expect(result.ok).toBe(true);
    const shares = onlyTable(fixture)
      .rows.map((entry) => entry.cells[3])
      .filter((cell) => cell?.kind === 'SHARE');
    expect(shares).toHaveLength(3);
    expect(shares.every((cell) => cell?.kind === 'SHARE' && cell.whole === 0)).toBe(true);
  });

  it('heading copy: distribution lines are exact', async () => {
    const fixture = build();

    await fixture.run(distributionRequest('LOCATION', 'POSITIONS'));

    expect(onlyTable(fixture).heading).toEqual([
      'Аналітика залишків — Розподіл',
      'Групування: Місце зберігання',
      'Показник: Позиції',
      'Поточні позитивні залишки проведених операцій; чернетки не враховуються',
      'Сформовано 26.10.2026 14:05',
    ]);
    expect(onlyTable(fixture).columns).toEqual([
      { title: 'Місце зберігання', width: 32 },
      { title: 'Позиції', width: 12 },
      { title: 'Вартість', width: 16 },
      { title: 'Частка вартості', width: 16 },
    ]);
  });

  it('heading copy: value metric reads «Вартість»', async () => {
    const fixture = build();

    await fixture.run(distributionRequest('SOURCE', 'VALUE'));

    expect(onlyTable(fixture).heading[2]).toBe('Показник: Вартість');
  });
});

describe('BalanceAnalyticsExport relationships', () => {
  const relationships = [
    parent('l1', 'Склад 1/2', { valueMinor: 400, positionCount: 3 }, [
      child('p1', 'Бачурний', 100),
      child('p2', 'Коваль', 300, 2),
    ]),
    parent('l2', 'Кабінет', { valueMinor: 600, positionCount: 1 }, [child('p3', 'Мельник', 600)]),
  ];

  it('relationships: parent rows carry GROUP and relatedCount, children follow sorted by value with «—»', async () => {
    const fixture = build({ relationships, totalValueMinor: 1000 });

    await fixture.run(relationshipsRequest('VALUE'));

    const table = onlyTable(fixture);
    expect(table.sheetName).toBe("Зв'язки");
    expect(table.rows).toEqual([
      {
        role: 'GROUP',
        cells: [text('Кабінет'), count(1), count(1), money(600), share(600, 1000)],
      },
      { cells: [text('Мельник'), text('—'), count(1), money(600), share(600, 1000)] },
      {
        role: 'GROUP',
        cells: [text('Склад 1/2'), count(2), count(3), money(400), share(400, 1000)],
      },
      { cells: [text('Коваль'), text('—'), count(2), money(300), share(300, 1000)] },
      { cells: [text('Бачурний'), text('—'), count(1), money(100), share(100, 1000)] },
      {
        role: 'TOTAL',
        cells: [text('Усього'), text(''), text(''), money(1000), share(1000, 1000)],
      },
    ]);
  });

  it('missing children: a parent whose only children are «Не зазначено» keeps relatedCount 0 as a number and still writes them', async () => {
    const orphan: HomeRelationshipGroupDto = {
      ...parent('l3', 'Склад', { valueMinor: 50, positionCount: 1 }, [
        { ...child('missing', 'Не закріплено', 50), referenceId: null, isMissing: true },
      ]),
      relatedCount: 0,
    };
    const fixture = build({ relationships: [orphan], totalValueMinor: 50 });

    await fixture.run(relationshipsRequest());

    const [parentRow, childRow] = onlyTable(fixture).rows;
    expect(parentRow?.cells[1]).toEqual(count(0));
    expect(childRow?.cells[0]).toEqual(text('Не закріплено'));
  });

  it('zero total value: relationship shares carry whole 0', async () => {
    const fixture = build({
      relationships: [
        parent('l', 'Склад', { valueMinor: 0, positionCount: 1 }, [child('p', 'Особа', 0)]),
      ],
      totalValueMinor: 0,
    });

    const result = await fixture.run(relationshipsRequest());

    expect(result.ok).toBe(true);
    const cells = onlyTable(fixture).rows.flatMap((entry) => entry.cells);
    const shares = cells.filter((cell) => cell.kind === 'SHARE');
    expect(shares).toHaveLength(3);
    expect(shares.every((cell) => cell.kind === 'SHARE' && cell.whole === 0)).toBe(true);
  });

  it('heading copy: relationship lines and columns are exact', async () => {
    const fixture = build({ relationships });

    await fixture.run(relationshipsRequest('POSITIONS'));

    const table = onlyTable(fixture);
    expect(table.heading).toEqual([
      "Аналітика залишків — Зв'язки",
      'Основний вимір: Місце зберігання',
      "Пов'язаний вимір: Відповідальна особа",
      'Сортування: за позиціями',
      'Поточні позитивні залишки проведених операцій; чернетки не враховуються',
      'Сформовано 26.10.2026 14:05',
    ]);
    expect(table.columns).toEqual([
      { title: 'Місце зберігання', width: 32 },
      { title: "Пов'язаних: Відповідальна особа", width: 16 },
      { title: 'Позиції', width: 12 },
      { title: 'Вартість', width: 16 },
      { title: 'Частка вартості', width: 16 },
    ]);
  });

  it('heading copy: sort names for the other two sorts', async () => {
    const byRelations = build({ relationships });
    await byRelations.run(relationshipsRequest('RELATIONS'));
    expect(onlyTable(byRelations).heading[3]).toBe("Сортування: за зв'язками");

    const byValue = build({ relationships });
    await byValue.run(relationshipsRequest('VALUE'));
    expect(onlyTable(byValue).heading[3]).toBe('Сортування: за вартістю');
  });

  it('relationship request is read for the requested pair', async () => {
    const fixture = build({ relationships });

    await fixture.run({
      mode: 'RELATIONSHIPS',
      primaryDimension: 'SOURCE',
      secondaryDimension: 'BOOK',
      sort: 'VALUE',
    });

    expect(fixture.getRelationships).toHaveBeenCalledWith({
      primaryDimension: 'SOURCE',
      secondaryDimension: 'BOOK',
    });
  });
});

describe('BalanceAnalyticsExport flow', () => {
  it('empty selection: no positive balance fails before the dialog opens', async () => {
    const fixture = build({ positionCount: 0, groups: [] });

    const result = await fixture.run(distributionRequest('SOURCE'));

    expect(result).toEqual(
      err({ code: 'EXPORT_EMPTY_SELECTION', message: 'Майна з позитивним залишком немає' }),
    );
    expect(fixture.chooseDestination).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
  });

  it('cancelled dialog: reports CANCELLED and writes nothing', async () => {
    const fixture = build();
    fixture.chooseDestination.mockResolvedValueOnce(null);

    const result = await fixture.run(distributionRequest('SOURCE'));

    expect(result).toEqual(ok({ status: 'CANCELLED' }));
    expect(fixture.write).not.toHaveBeenCalled();
  });

  it('file name: the dimension is in the name and the group name is not, sanitized', async () => {
    const distribution = build({ groups: [row('a', 'Склад 1/2', 1000, 2)] });
    await distribution.run(distributionRequest('LOCATION'));
    expect(distribution.chooseDestination).toHaveBeenCalledWith(
      'Аналітика залишків — Місце зберігання 26.10.2026.xlsx',
    );

    const related = build({
      relationships: [parent('l', 'Склад 1/2', { valueMinor: 1, positionCount: 1 }, [])],
    });
    await related.run(relationshipsRequest());
    expect(related.chooseDestination).toHaveBeenCalledWith(
      "Зв'язки Місце зберігання — Відповідальна особа 26.10.2026.xlsx",
    );
  });

  it('unconfirmed balances: a mismatch adds the warning line, a consistent journal does not', async () => {
    const mismatch = build({ wasConsistent: false });
    await mismatch.run(distributionRequest('SOURCE'));
    expect(onlyTable(mismatch).heading).toContain('Залишки не підтверджені перевіркою');

    const consistent = build({ wasConsistent: true });
    await consistent.run(distributionRequest('SOURCE'));
    expect(onlyTable(consistent).heading).not.toContain('Залишки не підтверджені перевіркою');
  });

  it('a write failure is returned as the typed failure', async () => {
    const fixture = build();
    fixture.write.mockResolvedValueOnce(
      err({ code: 'EXPORT_WRITE_FAILURE', message: 'Не вдалося записати файл' }),
    );

    const result = await fixture.run(distributionRequest('SOURCE'));

    expect(result).toEqual(
      err({ code: 'EXPORT_WRITE_FAILURE', message: 'Не вдалося записати файл' }),
    );
  });
});
