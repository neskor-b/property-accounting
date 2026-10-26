import { err, ok, type Result } from '../../domain/result';
import {
  hasOverlappingPositions,
  homeDimensionLabels,
  orderDistributionGroups,
  orderRelationshipGroups,
} from '../../shared/home/balance-analytics';
import type {
  HomeAnalyticsExportOutcomeDto,
  HomeAnalyticsExportRequest,
  HomeDistributionDto,
  HomeDistributionRowDto,
  HomeRelationshipGroupDto,
  HomeRelationshipSort,
  HomeSummaryDto,
} from '../../shared/home/contract';
import {
  formatHeadingDate,
  formatHeadingTimestamp,
  sanitizeFileNameFragment,
  type SpreadsheetCell,
  type SpreadsheetRow,
  type SpreadsheetTable,
  type SpreadsheetWriter,
} from '../export/spreadsheet';
import { resolveBalanceHealth } from '../operations/balance-health';
import type { OperationReader } from '../operations/ports';
import type { HomeFailure } from './failures';
import type { HomeReader } from './ports';

/** What the export reads, resolved before the clerk is asked for a destination. */
type Selection =
  | {
      readonly mode: 'DISTRIBUTION';
      readonly request: Extract<HomeAnalyticsExportRequest, { mode: 'DISTRIBUTION' }>;
      readonly groups: readonly HomeDistributionRowDto[];
    }
  | {
      readonly mode: 'RELATIONSHIPS';
      readonly request: Extract<HomeAnalyticsExportRequest, { mode: 'RELATIONSHIPS' }>;
      readonly groups: readonly HomeRelationshipGroupDto[];
    };

const currentBalancesNote =
  'Поточні позитивні залишки проведених операцій; чернетки не враховуються';
const unconfirmedBalancesNote = 'Залишки не підтверджені перевіркою';
const overlappingPositionsNote = 'Одна позиція може входити до кількох груп';
const noRelatedCountText = '—';

const metricLabels = { VALUE: 'Вартість', POSITIONS: 'Позиції' } as const;
const sortLabels: Record<HomeRelationshipSort, string> = {
  RELATIONS: "за зв'язками",
  POSITIONS: 'за позиціями',
  VALUE: 'за вартістю',
};

const text = (value: string): SpreadsheetCell => ({ kind: 'TEXT', value });
const count = (value: number): SpreadsheetCell => ({ kind: 'COUNT', value });
const money = (minor: number): SpreadsheetCell => ({ kind: 'MONEY', minor });
const share = (part: number, whole: number): SpreadsheetCell => ({ kind: 'SHARE', part, whole });

function fileName(selection: Selection, now: Date): string {
  const date = formatHeadingDate(now);
  const { request } = selection;
  const stem =
    request.mode === 'DISTRIBUTION'
      ? `Аналітика залишків — ${homeDimensionLabels[request.dimension]}`
      : `Зв'язки ${homeDimensionLabels[request.primaryDimension]} — ${homeDimensionLabels[request.secondaryDimension]}`;
  return `${sanitizeFileNameFragment(stem)} ${date}.xlsx`;
}

function headingLines(input: {
  readonly selection: Selection;
  readonly confirmed: boolean;
  readonly now: Date;
}): readonly string[] {
  const { request } = input.selection;
  const own =
    request.mode === 'DISTRIBUTION'
      ? [
          'Аналітика залишків — Розподіл',
          `Групування: ${homeDimensionLabels[request.dimension]}`,
          `Показник: ${metricLabels[request.metric]}`,
        ]
      : [
          "Аналітика залишків — Зв'язки",
          `Основний вимір: ${homeDimensionLabels[request.primaryDimension]}`,
          `Пов'язаний вимір: ${homeDimensionLabels[request.secondaryDimension]}`,
          `Сортування: ${sortLabels[request.sort]}`,
        ];
  return [
    ...own,
    currentBalancesNote,
    ...(input.confirmed ? [] : [unconfirmedBalancesNote]),
    `Сформовано ${formatHeadingTimestamp(input.now)}`,
  ];
}

function distributionTable(input: {
  readonly request: Extract<HomeAnalyticsExportRequest, { mode: 'DISTRIBUTION' }>;
  readonly groups: readonly HomeDistributionRowDto[];
  readonly summary: HomeSummaryDto;
  readonly heading: readonly string[];
}): SpreadsheetTable {
  const { request, summary } = input;
  const overlapping = hasOverlappingPositions(request.dimension);
  const total = summary.totalValueMinor;
  const rows: SpreadsheetRow[] = orderDistributionGroups(input.groups, request.metric).map(
    (group) => ({
      cells: [
        text(group.name),
        count(group.positionCount),
        money(group.valueMinor),
        share(group.valueMinor, total),
      ],
    }),
  );
  rows.push({
    role: 'TOTAL',
    cells: [
      text('Усього'),
      overlapping ? text('') : count(summary.positionCount),
      money(total),
      share(total, total),
    ],
  });
  if (overlapping) rows.push({ cells: [text(overlappingPositionsNote)] });
  return {
    sheetName: 'Розподіл',
    heading: input.heading,
    columns: [
      { title: homeDimensionLabels[request.dimension], width: 32 },
      { title: 'Позиції', width: 12 },
      { title: 'Вартість', width: 16 },
      { title: 'Частка вартості', width: 16 },
    ],
    rows,
  };
}

function relationshipsTable(input: {
  readonly request: Extract<HomeAnalyticsExportRequest, { mode: 'RELATIONSHIPS' }>;
  readonly groups: readonly HomeRelationshipGroupDto[];
  readonly summary: HomeSummaryDto;
  readonly heading: readonly string[];
}): SpreadsheetTable {
  const { request } = input;
  const total = input.summary.totalValueMinor;
  const rows: SpreadsheetRow[] = orderRelationshipGroups(input.groups, request.sort).flatMap(
    (group): SpreadsheetRow[] => [
      {
        role: 'GROUP',
        cells: [
          text(group.name),
          count(group.relatedCount),
          count(group.positionCount),
          money(group.valueMinor),
          share(group.valueMinor, total),
        ],
      },
      ...group.children.map((entry) => ({
        cells: [
          text(entry.name),
          text(noRelatedCountText),
          count(entry.positionCount),
          money(entry.valueMinor),
          share(entry.valueMinor, total),
        ],
      })),
    ],
  );
  rows.push({
    role: 'TOTAL',
    cells: [text('Усього'), text(''), text(''), money(total), share(total, total)],
  });
  return {
    sheetName: "Зв'язки",
    heading: input.heading,
    columns: [
      { title: homeDimensionLabels[request.primaryDimension], width: 32 },
      { title: `Пов'язаних: ${homeDimensionLabels[request.secondaryDimension]}`, width: 16 },
      { title: 'Позиції', width: 12 },
      { title: 'Вартість', width: 16 },
      { title: 'Частка вартості', width: 16 },
    ],
    rows,
  };
}

/**
 * Writes the on-screen balance-analytics selection — a distribution or a relationship pair — to a
 * spreadsheet, every group of it rather than a page. It reads through `HomeReader`, the same source
 * the screen uses, and orders groups with the screen's shared rule, so file and screen agree to
 * the kopiyka. One entry point: the selection is read and checked before the caller is asked for a
 * destination, so a database with no positive balance never opens a dialog.
 */
export class BalanceAnalyticsExport {
  public constructor(
    private readonly reader: Pick<HomeReader, 'getOverview' | 'getRelationships'>,
    private readonly balances: Pick<OperationReader, 'checkBalances'>,
    private readonly writer: SpreadsheetWriter,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * `EXPORT_EMPTY_SELECTION` comes before `chooseDestination` is called. `chooseDestination`
   * returns `null` when the clerk cancels, which is a `CANCELLED` outcome, not a failure. A journal
   * the check cannot confirm does not block the export; the file says so in its heading.
   */
  public async execute(input: {
    readonly request: HomeAnalyticsExportRequest;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<HomeAnalyticsExportOutcomeDto, HomeFailure>> {
    const overview = await this.reader.getOverview();
    if (!overview.ok) return overview;
    if (overview.value.summary.positionCount === 0) {
      return err({
        code: 'EXPORT_EMPTY_SELECTION',
        message: 'Майна з позитивним залишком немає',
      });
    }
    const selection = await this.readSelection(input.request, overview.value.distributions);
    if (!selection.ok) return selection;
    const health = resolveBalanceHealth(await this.balances.checkBalances());
    if (!health.ok) return health;

    const now = this.now();
    const destinationPath = await input.chooseDestination(fileName(selection.value, now));
    if (destinationPath === null) return ok({ status: 'CANCELLED' });

    const heading = headingLines({
      selection: selection.value,
      confirmed: health.value.status === 'CONSISTENT',
      now,
    });
    const { summary } = overview.value;
    const selected = selection.value;
    const table =
      selected.mode === 'DISTRIBUTION'
        ? distributionTable({ ...selected, summary, heading })
        : relationshipsTable({ ...selected, summary, heading });
    const written = await this.writer.write({ destinationPath, table });
    if (!written.ok) return written;
    return ok({ status: 'CREATED', filePath: destinationPath });
  }

  private async readSelection(
    request: HomeAnalyticsExportRequest,
    distributions: readonly HomeDistributionDto[],
  ): Promise<Result<Selection, HomeFailure>> {
    if (request.mode === 'RELATIONSHIPS') {
      const relationships = await this.reader.getRelationships({
        primaryDimension: request.primaryDimension,
        secondaryDimension: request.secondaryDimension,
      });
      if (!relationships.ok) return relationships;
      return ok({ mode: 'RELATIONSHIPS', request, groups: relationships.value.groups });
    }
    const distribution = distributions.find((entry) => entry.dimension === request.dimension);
    if (distribution === undefined) {
      throw new Error(`The overview has no distribution for ${request.dimension}`);
    }
    return ok({ mode: 'DISTRIBUTION', request, groups: distribution.groups });
  }
}
