/**
 * Decides what an import would do with every row of a file, from the file, the registry and the
 * user's decisions alone. Pure: the preview on the screen and the commit that writes both call
 * this function with the same input, so what the user approved is what is written.
 *
 * Rows are matched to cards by `CardIndex` (the same rule reconciliation uses). Rows that reach a
 * card of the registry are grouped per card and holder and decided together; every other row
 * either creates a card or joins one the file created earlier. A row that cannot import is
 * skipped and reported; nothing it touched (cards, new places or people) is created. Every row
 * that reached a registry card, whatever its quantity decision, also offers values for the card's
 * empty attributes, which `resolveCardEnrichments` turns into one package per card.
 */
import {
  isEnrichable,
  resolveCardEnrichments,
  type EnrichmentOffer,
  type OfferedValue,
} from './card-enrichment';
import { foldName } from './import-cell';
import { isHolderLevel, type ColumnMapping, type ReferenceField } from './import-fields';
import {
  enrichableFields,
  rowProblemActions,
  type CardDetails,
  type CardEnrichment,
  type EnrichableField,
  type ExistingCardPolicy,
  type ImportDecisions,
  type NewCard,
  type NewReference,
  type NumberFailureDetail,
  type PlannedRef,
  type Receipt,
  type ReceiptLine,
  type ResolvedImport,
  type RowAction,
  type RowProblem,
  type RowProblemDetail,
  type RowProblemKind,
} from './import-problems';
import { ReferenceResolver, type ResolvedReference } from './import-references';
import {
  CardIndex,
  type HolderBalance,
  type MatchableCard,
  type StatementCatalog,
} from './statement-matching';
import {
  identityOf,
  readStatementRows,
  type SourceRow,
  type StatementRow,
  type ValueOverride,
} from './statement-rows';

export type ResolveInput = {
  readonly rows: readonly SourceRow[];
  readonly mapping: ColumnMapping;
  readonly catalog: StatementCatalog;
  readonly decisions: ImportDecisions;
  readonly overrides: readonly ValueOverride[];
  /** What an import does with a card already in the registry when the user said nothing. */
  readonly existingCardPolicy: ExistingCardPolicy;
};

type Placement = {
  readonly location: ResolvedReference;
  readonly person: ResolvedReference | null;
};

/** `RECEIPT` posts stock at the holder; `WRITE_OFF` takes it out of the holder's storage share. */
type Success = {
  readonly kind: 'RECEIPT' | 'WRITE_OFF';
  readonly rows: readonly number[];
  readonly card: PlannedRef;
  readonly placement: Placement;
  readonly quantityMilli: number;
};

type NewCardDraft = {
  readonly firstRow: number;
  readonly nomenclatureNumber: string | null;
  readonly inventoryNumber: string | null;
  readonly details: CardDetails;
  readonly sheet: string | null;
  readonly book: ResolvedReference | null;
  readonly category: ResolvedReference | null;
  readonly source: ResolvedReference | null;
};

type ExistingGroup = {
  readonly card: MatchableCard;
  readonly placement: Placement;
  readonly rows: number[];
  readonly label: string;
  readonly firstDetails: CardDetails;
  quantityMilli: number;
};

const requiredFields = ['NAME', 'UNIT', 'PRICE', 'QUANTITY', 'LOCATION'] as const;

function referenceKey(reference: ResolvedReference): string {
  return reference.kind === 'EXISTING' ? `E:${reference.id}` : `P:${reference.key}`;
}

function plannedKey(reference: PlannedRef): string {
  return reference.kind === 'EXISTING' ? `E:${reference.id}` : `N:${reference.index}`;
}

function sameDetails(left: CardDetails, right: CardDetails): boolean {
  return (
    foldName(left.name) === foldName(right.name) &&
    foldName(left.unit) === foldName(right.unit) &&
    left.unitPriceMinor === right.unitPriceMinor
  );
}

/** Whether the row names its card by either number; only a row with neither is matched by name. */
function hasNumber(row: StatementRow): boolean {
  return row.values.NOMENCLATURE_NUMBER !== '' || row.values.INVENTORY_NUMBER !== '';
}

function sum(balances: readonly HolderBalance[]): number {
  return balances.reduce((total, balance) => total + balance.quantityMilli, 0);
}

export function resolveImport(input: ResolveInput): ResolvedImport {
  const statementRows = readStatementRows(input);
  const refs = new ReferenceResolver(input.catalog.references, input.decisions.references);
  const index = new CardIndex(input.catalog.cards);
  const registryCards = new Map(input.catalog.cards.map((card) => [card.id, card]));
  const rowsByNumber = new Map(statementRows.map((row) => [row.row, row]));
  const holderLevel = isHolderLevel(input.mapping);
  const decisionOf = new Map<string, RowAction>(
    input.decisions.rows.map((decision) => [
      `${decision.row}:${decision.problem}`,
      decision.action,
    ]),
  );
  const appliedDecisions = new Set<string>();
  const balancesOf = new Map<string, HolderBalance[]>();
  for (const balance of input.catalog.holders) {
    const list = balancesOf.get(balance.cardId) ?? [];
    list.push(balance);
    balancesOf.set(balance.cardId, list);
  }

  const problems: RowProblem[] = [];
  const skipped = new Set<number>();
  const successes: Success[] = [];
  const newCards: NewCardDraft[] = [];
  const fileCardPosition = new Map<string, number>();
  const generatedByKey = new Map<string, number>();
  const existingGroups = new Map<string, ExistingGroup>();

  const labelOf = (row: StatementRow): string =>
    row.values.NOMENCLATURE_NUMBER ||
    row.values.INVENTORY_NUMBER ||
    row.values.NAME ||
    `Рядок ${row.row}`;
  const cardLabel = (card: MatchableCard): string =>
    card.nomenclatureNumber || `Рядок ${card.firstRow ?? ''}`;
  const detailsOf = (row: StatementRow): CardDetails => ({
    name: row.values.NAME,
    unit: row.values.UNIT,
    unitPriceMinor: row.priceMinor ?? 0,
  });
  const quantityOf = (row: StatementRow): number => row.quantityMilli ?? 0;

  function pick(row: number, kind: RowProblemKind, candidates: readonly string[]): RowAction {
    const rule = rowProblemActions[kind];
    const key = `${row}:${kind}`;
    const decision = decisionOf.get(key);
    if (
      decision !== undefined &&
      rule.allowed.includes(decision.kind) &&
      (decision.kind !== 'USE_CARD' || candidates.includes(decision.nomenclatureNumber))
    ) {
      appliedDecisions.add(key);
      return decision;
    }
    return rule.fallback === 'POLICY'
      ? { kind: input.existingCardPolicy }
      : { kind: rule.fallback };
  }

  function report(
    at: { readonly row: number; readonly label: string },
    detail: RowProblemDetail,
    candidates: readonly string[] = [],
  ): RowAction {
    const effective = pick(at.row, detail.kind, candidates);
    problems.push({
      ...detail,
      row: at.row,
      label: at.label,
      actions: rowProblemActions[detail.kind].allowed,
      effective,
    });
    return effective;
  }

  /** A reference column's value; `failed` rows are already reported or skipped. */
  function referenceOf(
    row: StatementRow,
    field: ReferenceField,
  ):
    | { readonly failed: true }
    | { readonly failed: false; readonly target: ResolvedReference | null } {
    const outcome = refs.resolve({ field, text: row.values[field], row: row.row });
    switch (outcome.kind) {
      case 'EMPTY':
        return { failed: false, target: null };
      case 'TARGET':
        return { failed: false, target: outcome.target };
      case 'SKIP':
        skipped.add(row.row);
        return { failed: true };
      case 'INACTIVE':
        report(
          { row: row.row, label: labelOf(row) },
          { kind: 'INACTIVE_REFERENCE', field, name: outcome.name },
        );
        skipped.add(row.row);
        return { failed: true };
    }
  }

  function placementOf(row: StatementRow): Placement | null {
    const location = referenceOf(row, 'LOCATION');
    if (location.failed || location.target === null) return null;
    const person = referenceOf(row, 'PERSON');
    if (person.failed) return null;
    return { location: location.target, person: person.target };
  }

  /** Plans a card from the row; one with a number becomes matchable for the file's later rows. */
  function createCard(row: StatementRow): PlannedRef | null {
    const book = referenceOf(row, 'BOOK');
    if (book.failed) return null;
    const category = referenceOf(row, 'CATEGORY');
    if (category.failed) return null;
    const source = referenceOf(row, 'SOURCE');
    if (source.failed) return null;
    const { nomenclatureNumber, inventoryNumber } = identityOf(row);
    const position = newCards.length;
    newCards.push({
      firstRow: row.row,
      nomenclatureNumber: nomenclatureNumber === '' ? null : nomenclatureNumber,
      inventoryNumber: inventoryNumber === '' ? null : inventoryNumber,
      details: detailsOf(row),
      sheet: row.values.SHEET === '' ? null : row.values.SHEET,
      book: book.target,
      category: category.target,
      source: source.target,
    });
    if (nomenclatureNumber !== '' || inventoryNumber !== '') {
      const id = `file:${position}`;
      fileCardPosition.set(id, position);
      index.add({
        id,
        nomenclatureNumber,
        inventoryNumber: inventoryNumber === '' ? null : inventoryNumber,
        ...detailsOf(row),
        isActive: true,
        origin: 'FILE',
        firstRow: row.row,
      });
    }
    return { kind: 'NEW', index: position };
  }

  function addNew(row: StatementRow, placement: Placement, card: PlannedRef): void {
    successes.push({
      kind: 'RECEIPT',
      rows: [row.row],
      card,
      placement,
      quantityMilli: quantityOf(row),
    });
  }

  function addToExisting(row: StatementRow, card: MatchableCard, placement: Placement): void {
    const holder = holderLevel
      ? `${referenceKey(placement.location)}|${placement.person === null ? '' : referenceKey(placement.person)}`
      : '';
    const key = `${card.id}|${holder}`;
    const group = existingGroups.get(key);
    if (group === undefined) {
      existingGroups.set(key, {
        card,
        placement,
        rows: [row.row],
        label: labelOf(row),
        firstDetails: detailsOf(row),
        quantityMilli: quantityOf(row),
      });
      return;
    }
    group.rows.push(row.row);
    group.quantityMilli += quantityOf(row);
  }

  /**
   * The row means `card`: a card the file created earlier, or one of the registry. A card the
   * file creates without a number takes the row's, which `match` found free, so the order of the
   * rows of one new card does not change the outcome. The order of rows does matter when a new
   * card of the file and a registry card with an empty inventory number claim the same one: in
   * both orders the new card gets the number and the registry card does not, but when the new
   * card's row comes first the registry card's row is an `IDENTITY_CONFLICT` and is skipped with
   * its movement, and when it comes second only the card's enrichment is blocked
   * (`INVENTORY_NUMBER_TAKEN`) and the row's movement goes on. Both are shown before any write.
   */
  function placeOnCard(row: StatementRow, card: MatchableCard, placement: Placement): void {
    const position = fileCardPosition.get(card.id);
    if (position === undefined) {
      addToExisting(row, card, placement);
      return;
    }
    const { nomenclatureNumber, inventoryNumber } = identityOf(row);
    const adopted: MatchableCard = {
      ...card,
      nomenclatureNumber: card.nomenclatureNumber || nomenclatureNumber,
      inventoryNumber: card.inventoryNumber ?? (inventoryNumber || null),
    };
    const draft = newCards[position];
    if (
      draft !== undefined &&
      (adopted.nomenclatureNumber !== card.nomenclatureNumber ||
        adopted.inventoryNumber !== card.inventoryNumber)
    ) {
      newCards[position] = {
        ...draft,
        nomenclatureNumber: adopted.nomenclatureNumber || null,
        inventoryNumber: adopted.inventoryNumber,
      };
      index.add(adopted);
    }
    addNew(row, placement, { kind: 'NEW', index: position });
  }

  function placeOnGeneratedCard(row: StatementRow, placement: Placement): void {
    const key = [foldName(row.values.NAME), foldName(row.values.UNIT), row.priceMinor ?? ''].join(
      '|',
    );
    const known = generatedByKey.get(key);
    if (known !== undefined) {
      addNew(row, placement, { kind: 'NEW', index: known });
      return;
    }
    const created = createCard(row);
    if (created === null || created.kind !== 'NEW') return;
    generatedByKey.set(key, created.index);
    addNew(row, placement, created);
  }

  /** A row whose card is known: a registry card joins its group, a file card is checked first. */
  function placeOnFound(row: StatementRow, card: MatchableCard, placement: Placement): void {
    const details = detailsOf(row);
    if (card.origin === 'REGISTRY' || sameDetails(card, details)) {
      placeOnCard(row, card, placement);
      return;
    }
    const action = report(
      { row: row.row, label: labelOf(row) },
      {
        kind: 'CONFLICTS_WITH_EARLIER_ROW',
        nomenclatureNumber: card.nomenclatureNumber,
        earlierRow: card.firstRow ?? row.row,
        file: details,
        earlier: { name: card.name, unit: card.unit, unitPriceMinor: card.unitPriceMinor },
      },
    );
    if (action.kind === 'USE_FIRST_ROW') placeOnCard(row, card, placement);
    else skipped.add(row.row);
  }

  /**
   * A row with a number no card has: a new card, unless the user merges it into an active card of
   * the same name, unit and price whose inventory number does not contradict the file's.
   */
  function placeOnNewNumberedCard(row: StatementRow, placement: Placement): void {
    const details = detailsOf(row);
    const inventoryNumber = row.values.INVENTORY_NUMBER;
    const similar = index
      .sameKey({ name: details.name, unit: details.unit, priceMinor: details.unitPriceMinor })
      .filter((card) => inventoryNumber === '' || card.inventoryNumber === null);
    if (similar.length > 0) {
      const numbers = similar.map((card) => card.nomenclatureNumber);
      const action = report(
        { row: row.row, label: labelOf(row) },
        { kind: 'POSSIBLE_DUPLICATE', candidates: numbers },
        numbers,
      );
      if (action.kind === 'USE_CARD') {
        const chosen = similar.find(
          (card) => card.nomenclatureNumber === action.nomenclatureNumber,
        );
        if (chosen !== undefined) {
          placeOnCard(row, chosen, placement);
          return;
        }
      }
    }
    const created = createCard(row);
    if (created === null) return;
    addNew(row, placement, created);
  }

  /** A row without numbers that fits several cards by name: the user picks, creates or skips. */
  function placeOnAmbiguous(
    row: StatementRow,
    candidates: readonly MatchableCard[],
    placement: Placement,
  ): void {
    const numbers = candidates.map((card) => card.nomenclatureNumber);
    const action = report(
      { row: row.row, label: labelOf(row) },
      { kind: 'AMBIGUOUS_CARD', candidates: numbers },
      numbers,
    );
    if (action.kind === 'USE_CARD') {
      const chosen = candidates.find(
        (card) => card.nomenclatureNumber === action.nomenclatureNumber,
      );
      if (chosen !== undefined) {
        placeOnCard(row, chosen, placement);
        return;
      }
    }
    if (action.kind === 'CREATE_NEW_CARD') placeOnGeneratedCard(row, placement);
    else skipped.add(row.row);
  }

  function processRow(row: StatementRow, placement: Placement): void {
    const identity = identityOf(row);
    const at = { row: row.row, label: labelOf(row) };
    const match = index.match(identity);
    switch (match.kind) {
      case 'FOUND':
        placeOnFound(row, match.card, placement);
        return;
      case 'ARCHIVED':
        report(at, { kind: 'ARCHIVED_CARD', nomenclatureNumber: match.card.nomenclatureNumber });
        skipped.add(row.row);
        return;
      case 'IDENTITY_CONFLICT':
        report(at, {
          kind: 'IDENTITY_CONFLICT',
          nomenclatureNumber: match.nomenclatureNumber,
          inventoryNumber: match.inventoryNumber,
          candidates: match.candidates.map(cardLabel),
        });
        skipped.add(row.row);
        return;
      case 'NUMBER_CELL_LOOKALIKE':
        report(at, {
          kind: 'NUMBER_CELL_LOOKALIKE',
          field: match.field,
          fileNumber: match.fileNumber,
          lookalikes: match.candidates.map((card) =>
            match.field === 'NOMENCLATURE_NUMBER'
              ? card.nomenclatureNumber
              : (card.inventoryNumber ?? ''),
          ),
        });
        skipped.add(row.row);
        return;
      case 'AMBIGUOUS':
        placeOnAmbiguous(row, match.candidates, placement);
        return;
      case 'NOT_FOUND':
        if (hasNumber(row)) placeOnNewNumberedCard(row, placement);
        else placeOnGeneratedCard(row, placement);
        return;
      default: {
        const unreachable: never = match;
        throw new Error(`Unhandled card match: ${JSON.stringify(unreachable)}`);
      }
    }
  }

  const ready: StatementRow[] = [];
  for (const row of statementRows) {
    const at = { row: row.row, label: labelOf(row) };
    const missing = requiredFields.filter((field) => row.values[field] === '');
    if (missing.length > 0) {
      report(at, { kind: 'MISSING_VALUE', fields: missing });
      skipped.add(row.row);
      continue;
    }
    const failures: NumberFailureDetail[] = [...row.issues];
    if (row.quantityMilli === 0) {
      failures.push({ field: 'QUANTITY', text: row.values.QUANTITY, reason: 'NOT_POSITIVE' });
    }
    if (failures.length > 0) {
      report(at, { kind: 'INVALID_NUMBER', failures });
      skipped.add(row.row);
      continue;
    }
    ready.push(row);
  }

  // Rows with a number go first, so a row matched only by name sees every card the file numbers.
  const numbered = ready.filter(hasNumber);
  const unnumbered = ready.filter((row) => !hasNumber(row));
  for (const row of [...numbered, ...unnumbered]) {
    const placement = placementOf(row);
    if (placement === null) continue;
    processRow(row, placement);
  }

  /** The stock of the holder the group lands on, when that holder already exists. */
  const placementBalance = (group: ExistingGroup): HolderBalance | null => {
    const { location, person } = group.placement;
    if (location.kind !== 'EXISTING' || (person !== null && person.kind !== 'EXISTING'))
      return null;
    const personId = person === null ? null : person.id;
    const balances = balancesOf.get(group.card.id) ?? [];
    return (
      balances.find(
        (balance) => balance.locationId === location.id && balance.personId === personId,
      ) ?? null
    );
  };

  const groups = [...existingGroups.values()].sort(
    (left, right) => (left.rows[0] ?? 0) - (right.rows[0] ?? 0),
  );
  for (const group of groups) {
    const firstRow = group.rows[0] ?? 0;
    const holderBalance = placementBalance(group);
    // The registry's quantity is the version the file is compared with: the holder's when the
    // file names holders, the card's otherwise. Quantities are never added together.
    const registryQuantityMilli = holderLevel
      ? (holderBalance?.quantityMilli ?? 0)
      : sum(balancesOf.get(group.card.id) ?? []);
    const storageQuantityMilli = holderBalance?.storageQuantityMilli ?? 0;
    const setToFileDeltaMilli = group.quantityMilli - registryQuantityMilli;
    const setToFileBlocked = setToFileDeltaMilli < 0 && -setToFileDeltaMilli > storageQuantityMilli;
    const registry: CardDetails = {
      name: group.card.name,
      unit: group.card.unit,
      unitPriceMinor: group.card.unitPriceMinor,
    };
    const action = report(
      { row: firstRow, label: group.label },
      {
        kind: 'EXISTING_CARD',
        nomenclatureNumber: group.card.nomenclatureNumber,
        rows: group.rows,
        fileQuantityMilli: group.quantityMilli,
        registryQuantityMilli,
        storageQuantityMilli,
        setToFileDeltaMilli,
        setToFileBlocked,
        detailsDiffer: sameDetails(registry, group.firstDetails)
          ? null
          : { file: group.firstDetails, registry },
      },
    );
    if (action.kind === 'SET_TO_FILE' && setToFileDeltaMilli !== 0 && !setToFileBlocked) {
      successes.push({
        kind: setToFileDeltaMilli > 0 ? 'RECEIPT' : 'WRITE_OFF',
        rows: group.rows,
        card: { kind: 'EXISTING', id: group.card.id },
        placement: group.placement,
        quantityMilli: Math.abs(setToFileDeltaMilli),
      });
    } else {
      for (const row of group.rows) skipped.add(row);
    }
  }

  /** What a row's cell offers for an empty field of its registry card; `null` offers nothing. */
  const offeredValue = (row: StatementRow, field: EnrichableField): OfferedValue | null => {
    const text = row.values[field];
    if (text === '') return null;
    if (field === 'INVENTORY_NUMBER' || field === 'SHEET') return { kind: 'TEXT', text };
    const outcome = refs.resolve({ field, text, row: row.row });
    switch (outcome.kind) {
      case 'EMPTY':
      case 'SKIP':
        return null;
      case 'INACTIVE':
        return { kind: 'INACTIVE_REFERENCE', name: text };
      case 'TARGET': {
        const { target } = outcome;
        const record =
          target.kind === 'EXISTING'
            ? input.catalog.references[field].find((reference) => reference.id === target.id)
            : undefined;
        return { kind: 'REFERENCE', name: text, target, title: record?.name ?? text };
      }
    }
  };

  // Every row that reached a registry card offers its values, whatever the quantity decision.
  const offers: EnrichmentOffer[] = [];
  for (const group of groups) {
    const card = registryCards.get(group.card.id);
    if (card === undefined) continue;
    for (const rowNumber of group.rows) {
      const row = rowsByNumber.get(rowNumber);
      if (row === undefined) continue;
      for (const field of enrichableFields) {
        if (!isEnrichable(card, field)) continue;
        const value = offeredValue(row, field);
        if (value !== null) offers.push({ cardId: card.id, row: row.row, field, value });
      }
    }
  }
  const enrichment = resolveCardEnrichments({
    cards: input.catalog.cards,
    offers,
    plannedInventoryNumbers: newCards.flatMap((draft) =>
      draft.inventoryNumber === null
        ? []
        : [
            {
              inventoryNumber: draft.inventoryNumber,
              label: draft.nomenclatureNumber ?? `Рядок ${draft.firstRow}`,
            },
          ],
    ),
    decisions: input.decisions.enrichments,
  });

  successes.sort((left, right) => (left.rows[0] ?? 0) - (right.rows[0] ?? 0));
  const pendingPosition = new Map<string, number>();
  const newReferences: NewReference[] = [];
  const settle = (reference: ResolvedReference | null): PlannedRef | null => {
    if (reference === null) return null;
    if (reference.kind === 'EXISTING') return reference;
    let position = pendingPosition.get(reference.key);
    if (position === undefined) {
      position = newReferences.length;
      pendingPosition.set(reference.key, position);
      newReferences.push(refs.describe(reference.key));
    }
    return { kind: 'NEW', index: position };
  };

  type Bucket = Map<
    string,
    { location: PlannedRef; person: PlannedRef | null; lines: Map<string, ReceiptLine> }
  >;
  const buckets: Record<Success['kind'], Bucket> = { RECEIPT: new Map(), WRITE_OFF: new Map() };
  for (const success of successes) {
    const location = settle(success.placement.location);
    const person = settle(success.placement.person);
    if (location === null) continue;
    const key = `${plannedKey(location)}|${person === null ? '' : plannedKey(person)}`;
    const bucket = buckets[success.kind];
    const receipt = bucket.get(key) ?? { location, person, lines: new Map<string, ReceiptLine>() };
    const lineKey = plannedKey(success.card);
    const previous = receipt.lines.get(lineKey);
    receipt.lines.set(lineKey, {
      card: success.card,
      quantityMilli: (previous?.quantityMilli ?? 0) + success.quantityMilli,
    });
    bucket.set(key, receipt);
  }
  const planned = (bucket: Bucket): Receipt[] =>
    [...bucket.values()].map((receipt) => ({
      location: receipt.location,
      person: receipt.person,
      lines: [...receipt.lines.values()],
    }));

  const plannedCards: NewCard[] = newCards.map((draft) => ({
    nomenclatureNumber: draft.nomenclatureNumber,
    inventoryNumber: draft.inventoryNumber,
    name: draft.details.name,
    unit: draft.details.unit,
    unitPriceMinor: draft.details.unitPriceMinor,
    sheet: draft.sheet,
    book: settle(draft.book),
    category: settle(draft.category),
    source: settle(draft.source),
  }));
  const cardEnrichments: CardEnrichment[] = enrichment.planned.map((planned) => ({
    cardId: planned.cardId,
    inventoryNumber: planned.inventoryNumber,
    sheet: planned.sheet,
    book: settle(planned.book),
    category: settle(planned.category),
    source: settle(planned.source),
  }));
  const plannedReceipts = planned(buckets.RECEIPT);
  const plannedWriteOffs = planned(buckets.WRITE_OFF);

  const receiptLines = plannedReceipts.flatMap((receipt) => receipt.lines);
  const writeOffLines = plannedWriteOffs.flatMap((writeOff) => writeOff.lines);
  const existingCardsOf = (lines: readonly ReceiptLine[]): number =>
    new Set(lines.flatMap((line) => (line.card.kind === 'EXISTING' ? [line.card.id] : []))).size;
  const rowsImported = successes.reduce((total, success) => total + success.rows.length, 0);
  const rejectedRows = [
    ...new Set(
      input.decisions.rows
        .filter((decision) => !appliedDecisions.has(`${decision.row}:${decision.problem}`))
        .map((decision) => decision.row),
    ),
  ];

  return {
    problems: problems.sort((left, right) => left.row - right.row),
    referenceProblems: refs.problems(),
    enrichments: enrichment.proposals,
    rejectedDecisions: {
      rows: rejectedRows,
      references: refs.rejected(),
      enrichments: enrichment.rejected,
    },
    plan: {
      newReferences,
      newCards: plannedCards,
      receipts: plannedReceipts,
      writeOffs: plannedWriteOffs,
      cardEnrichments,
    },
    totals: {
      rowsRead: rowsImported + skipped.size,
      rowsImported,
      rowsSkipped: skipped.size,
      rowsMerged: Math.max(0, rowsImported - receiptLines.length - writeOffLines.length),
      newCards: plannedCards.length,
      generatedNumbers: plannedCards.filter((card) => card.nomenclatureNumber === null).length,
      existingCardsIncreased: existingCardsOf(receiptLines),
      existingCardsDecreased: existingCardsOf(writeOffLines),
      writeOffs: plannedWriteOffs.length,
      receipts: plannedReceipts.length,
      newReferences: newReferences.length,
      possibleDuplicates: problems.filter((problem) => problem.kind === 'POSSIBLE_DUPLICATE')
        .length,
      cardsEnriched: cardEnrichments.length,
    },
  };
}
