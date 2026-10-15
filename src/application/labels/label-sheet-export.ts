/**
 * Builds a PDF sheet of labels for chosen cards. Everything that can be refused — an empty or
 * oversized selection, a missing card, a code that cannot hold its content — is refused before
 * the caller is asked for a destination. Reads only; nothing in the database changes.
 * A dismissed save dialog is `CANCELLED`, not a failure.
 */
import { err, ok, type Result } from '../../domain/result';
import type { InventorySummaryDto } from '../../shared/inventory/contract';
import type { LabelsGenerateOutcomeDto, LabelsGenerateRequest } from '../../shared/labels/contract';
import type { InventoryReader } from '../inventory/ports';
import type { LabelFailure } from './failures';
import { buildLabelSpec, type LabelSpec } from './label-content';
import type { LabelSheetWriter } from './ports';

/** One PDF holds at most this many labels. */
export const maxLabelsPerSheet = 500;

/** The id filter of a catalog search takes at most this many ids. */
const searchChunkSize = 200;

function fileNameFor(today: string): string {
  const [year, month, day] = today.split('-');
  return `Етикетки ${day}.${month}.${year}.pdf`;
}

export class LabelSheetExport {
  public constructor(
    private readonly reader: Pick<InventoryReader, 'search'>,
    private readonly writer: LabelSheetWriter,
    private readonly today: () => string,
  ) {}

  public async execute(input: {
    readonly request: LabelsGenerateRequest;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<LabelsGenerateOutcomeDto, LabelFailure>> {
    const { request } = input;
    const labelCount = request.cards.reduce((sum, card) => sum + card.copies, 0);
    if (request.cards.length === 0) {
      return err({ code: 'LABELS_NONE_SELECTED', message: 'Позначте хоча б одну картку майна' });
    }
    if (labelCount > maxLabelsPerSheet) {
      return err({
        code: 'LABELS_TOO_MANY',
        message: `У файлі може бути не більше ${maxLabelsPerSheet} етикеток, а вибрано ${labelCount}`,
      });
    }
    const cards = this.readCards(request.cards.map((card) => card.inventoryItemId));
    if (!cards.ok) return cards;
    const labels: LabelSpec[] = [];
    for (const requested of request.cards) {
      const card = cards.value.get(requested.inventoryItemId);
      if (card === undefined) {
        return err({
          code: 'LABEL_CARD_NOT_FOUND',
          message: 'Картку майна не знайдено; оновіть вибір і повторіть',
        });
      }
      const spec = buildLabelSpec(card, request.code);
      if (!spec.ok) return spec;
      for (let copy = 0; copy < requested.copies; copy += 1) labels.push(spec.value);
    }
    const destinationPath = await input.chooseDestination(fileNameFor(this.today()));
    if (destinationPath === null) return ok({ status: 'CANCELLED' });
    const written = await this.writer.write({
      destinationPath,
      sheet: { codeKind: request.code.kind, grid: request.grid, labels },
    });
    if (!written.ok) return written;
    return ok({ status: 'CREATED', filePath: destinationPath, labelCount: labels.length });
  }

  private readCards(
    ids: readonly string[],
  ): Result<ReadonlyMap<string, InventorySummaryDto>, LabelFailure> {
    const found = new Map<string, InventorySummaryDto>();
    for (let offset = 0; offset < ids.length; offset += searchChunkSize) {
      const chunk = ids.slice(offset, offset + searchChunkSize);
      const page = this.reader.search({
        query: '',
        ids: chunk,
        state: 'ALL',
        limit: chunk.length,
        offset: 0,
      });
      if (!page.ok) return page;
      for (const card of page.value.items) found.set(card.id, card);
    }
    return ok(found);
  }
}
