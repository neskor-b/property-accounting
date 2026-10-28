/**
 * The write path of the Excel import: one transaction for the whole file. The file and the
 * registry are re-read and resolved inside it with the same `resolveImport` the preview used, so
 * what is written is what the user approved. Before the first write it refuses a decision that no
 * longer applies, an enrichment the review did not confirm by its fingerprint (so the enrichments
 * written are exactly the ones shown), a plan with no movement and no enrichment, and a missing or
 * wrong operation type for the movements the plan actually has. After the first write a refusal
 * from the card or operation rules throws `ImportRollback`, because a returned `Result` does not
 * roll the transaction back; `commit` turns it back into that failure.
 */
import type { ImportPlan, PlannedRef, Receipt } from '../../domain/excel-import/import-problems';
import { resolveImport } from '../../domain/excel-import/resolve-import';
import type { SourceRow } from '../../domain/excel-import/statement-rows';
import type { OperationDraft } from '../../domain/operations/operations';
import { err, ok, type Result } from '../../domain/result';
import type { ExcelImportRequest, ImportCommitDto } from '../../shared/excel-import/contract';
import type { InventoryCommands } from '../inventory/inventory-commands';
import type { LocationAssignmentWriter } from '../locations/ports';
import type { OperationCommands } from '../operations/operation-commands';
import type { OperationTypeQuery } from '../operation-types/ports';
import { storageFailure } from '../storage-failure';
import type { TransactionRunner } from '../transaction-runner';
import { importFailures, type ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ImportWriter, WorkbookReader } from './ports';

const importNote = 'Імпорт з Excel';

/** Thrown inside the transaction to roll it back; `commit` turns it into the failure it carries. */
class ImportRollback extends Error {
  public constructor(public readonly failure: ExcelImportFailure) {
    super(failure.code);
    this.name = 'ImportRollback';
  }
}

/** The plan only points at records it lists; a miss is a programming error, not a refusal. */
function at<Item>(items: readonly Item[], position: number): Item {
  const item = items[position];
  if (item === undefined) throw new Error('The import plan points past its own lists');
  return item;
}

export class ExcelImportCommands<Transaction> {
  public constructor(
    private readonly dependencies: {
      readonly reader: WorkbookReader;
      readonly transactions: TransactionRunner<Transaction>;
      readonly writer: ImportWriter<Transaction>;
      readonly cards: Pick<
        InventoryCommands<Transaction>,
        'createInTransaction' | 'enrichInTransaction'
      >;
      readonly operations: Pick<OperationCommands<Transaction>, 'postWithin'>;
      readonly operationTypes: OperationTypeQuery;
      readonly assignments: Pick<
        LocationAssignmentWriter<Transaction>,
        'listLocationIdsOfPerson' | 'replaceLocationsOfPerson'
      >;
      readonly system: {
        readonly createId: () => string;
        readonly createNomenclatureNumber: () => string;
      };
    },
  ) {}

  public async commit(
    request: ExcelImportRequest,
  ): Promise<Result<ImportCommitDto, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.dependencies.reader, request.source);
    if (!rows.ok) return rows;
    try {
      return await this.dependencies.transactions.run<ImportCommitDto, ExcelImportFailure>({
        persistenceFailure: storageFailure,
        work: (transaction) => this.write(transaction, request, rows.value),
      });
    } catch (error) {
      if (error instanceof ImportRollback) return err(error.failure);
      throw error;
    }
  }

  private write(
    transaction: Transaction,
    request: ExcelImportRequest,
    rows: readonly SourceRow[],
  ): Result<ImportCommitDto, ExcelImportFailure> {
    const { writer } = this.dependencies;
    const { parameters } = request;

    const resolved = resolveImport({
      rows,
      mapping: request.mapping,
      catalog: writer.readCatalog(transaction),
      decisions: request.decisions,
      overrides: request.overrides,
      existingCardPolicy: parameters.existingCardPolicy,
    });
    const { rejectedDecisions, plan } = resolved;
    const unreviewedEnrichment = resolved.enrichments.some(
      (proposal) => proposal.effective === 'ADD' && !proposal.decided,
    );
    if (
      rejectedDecisions.rows.length > 0 ||
      rejectedDecisions.references.length > 0 ||
      rejectedDecisions.enrichments.length > 0 ||
      unreviewedEnrichment
    ) {
      return err(importFailures.decisionStale);
    }
    if (
      plan.receipts.length === 0 &&
      plan.writeOffs.length === 0 &&
      plan.cardEnrichments.length === 0
    ) {
      return err(importFailures.nothingToImport);
    }
    if (plan.receipts.length > 0) {
      const receiptType = this.checkType(parameters.operationTypeId, 'INCOMING');
      if (!receiptType.ok) return receiptType;
    }
    if (plan.writeOffs.length > 0) {
      if (parameters.writeOffOperationTypeId === null) {
        return err(importFailures.writeOffTypeRequired);
      }
      const writeOffType = this.checkType(parameters.writeOffOperationTypeId, 'OUTGOING');
      if (!writeOffType.ok) return writeOffType;
    }

    this.apply(transaction, request, plan);

    return ok({
      newCards: plan.newCards.length,
      existingCardsIncreased: resolved.totals.existingCardsIncreased,
      existingCardsDecreased: resolved.totals.existingCardsDecreased,
      receipts: plan.receipts.length,
      writeOffs: plan.writeOffs.length,
      newReferences: plan.newReferences.length,
      rowsImported: resolved.totals.rowsImported,
      rowsSkipped: resolved.totals.rowsSkipped,
      cardsEnriched: plan.cardEnrichments.length,
    });
  }

  /** The type must be chosen, active and of the mechanism the movements need. */
  private checkType(
    operationTypeId: string | null,
    primitive: 'INCOMING' | 'OUTGOING',
  ): Result<void, ExcelImportFailure> {
    if (operationTypeId === null) return err(importFailures.operationTypeInvalid);
    const found = this.dependencies.operationTypes.find(operationTypeId);
    if (!found.ok) return found;
    if (found.value.primitive !== primitive || !found.value.isActive) {
      return err(importFailures.operationTypeInvalid);
    }
    return ok(undefined);
  }

  /** Every check has passed; a refusal from here on rolls the whole transaction back. */
  private apply(transaction: Transaction, request: ExcelImportRequest, plan: ImportPlan): void {
    const { writer, cards, operations, assignments, system } = this.dependencies;
    const { parameters } = request;
    const referenceIds = plan.newReferences.map((reference) =>
      writer.insertReference(transaction, reference),
    );
    const idOf = (reference: PlannedRef, ids: readonly string[]): string =>
      reference.kind === 'EXISTING' ? reference.id : at(ids, reference.index);
    const optionalIdOf = (reference: PlannedRef | null, ids: readonly string[]): string | null =>
      reference === null ? null : idOf(reference, ids);

    const cardIds = plan.newCards.map((card) => {
      const id = system.createId();
      const created = cards.createInTransaction(transaction, {
        id,
        request: {
          nomenclatureNumber: card.nomenclatureNumber ?? system.createNomenclatureNumber(),
          inventoryNumber: card.inventoryNumber,
          name: card.name,
          unit: card.unit,
          unitPriceMinor: card.unitPriceMinor,
          bookId: optionalIdOf(card.book, referenceIds),
          sheet: card.sheet,
          categoryId: optionalIdOf(card.category, referenceIds),
          sourceId: optionalIdOf(card.source, referenceIds),
          attachedDocumentId: null,
        },
      });
      if (!created.ok) throw new ImportRollback(created.error);
      return id;
    });

    for (const enrichment of plan.cardEnrichments) {
      const enriched = cards.enrichInTransaction(transaction, {
        cardId: enrichment.cardId,
        inventoryNumber: enrichment.inventoryNumber,
        sheet: enrichment.sheet,
        bookId: optionalIdOf(enrichment.book, referenceIds),
        categoryId: optionalIdOf(enrichment.category, referenceIds),
        sourceId: optionalIdOf(enrichment.source, referenceIds),
      });
      if (!enriched.ok) throw new ImportRollback(enriched.error);
    }

    const lineOf = (line: Receipt['lines'][number]) => ({
      inventoryItemId: idOf(line.card, cardIds),
      quantityMilli: line.quantityMilli,
      servedSince: null,
    });
    const holderOf = (receipt: Receipt) => ({
      locationId: idOf(receipt.location, referenceIds),
      personId: optionalIdOf(receipt.person, referenceIds),
    });
    const post = (draft: OperationDraft): void => {
      const posted = operations.postWithin(transaction, draft);
      if (!posted.ok) throw new ImportRollback(posted.error);
    };

    // A record the import created has no assignments yet, so the pair it was imported under is the
    // first one (decision 56). A pair of two existing records is configuration the import leaves alone.
    const newLocationsOfPerson = new Map<string, Set<string>>();
    for (const receipt of plan.receipts) {
      if (receipt.person === null) continue;
      if (receipt.location.kind === 'EXISTING' && receipt.person.kind === 'EXISTING') continue;
      const personId = idOf(receipt.person, referenceIds);
      const locations = newLocationsOfPerson.get(personId) ?? new Set<string>();
      locations.add(idOf(receipt.location, referenceIds));
      newLocationsOfPerson.set(personId, locations);
    }
    for (const [personId, locationIds] of newLocationsOfPerson) {
      const current = assignments.listLocationIdsOfPerson(transaction, { personId });
      assignments.replaceLocationsOfPerson(transaction, {
        personId,
        locationIds: [...new Set([...current, ...locationIds])],
      });
    }

    for (const writeOff of plan.writeOffs) {
      post({
        operationTypeId: parameters.writeOffOperationTypeId ?? '',
        state: 'POSTED',
        operationDate: parameters.operationDate,
        note: importNote,
        basisDocumentIds: parameters.writeOffBasisDocumentIds,
        source: holderOf(writeOff),
        destination: null,
        lines: writeOff.lines.map(lineOf),
      });
    }
    for (const receipt of plan.receipts) {
      post({
        operationTypeId: parameters.operationTypeId ?? '',
        state: 'POSTED',
        operationDate: parameters.operationDate,
        note: importNote,
        basisDocumentIds: parameters.basisDocumentIds,
        source: null,
        destination: holderOf(receipt),
        lines: receipt.lines.map(lineOf),
      });
    }
  }
}
