/**
 * The closed sets of an import's review screen: what can be wrong with a row, what the user may
 * decide about it, and the plan the decisions lead to. `rowProblemActions` is the single table
 * that says which actions each problem offers and which one applies when the user said nothing;
 * main validates decisions against it and the renderer draws its buttons from it.
 */
import type { IdentifierField, ImportField, ReferenceField } from './import-fields';

export const rowProblemKinds = [
  'MISSING_VALUE',
  'INVALID_NUMBER',
  'EXISTING_CARD',
  'CONFLICTS_WITH_EARLIER_ROW',
  'POSSIBLE_DUPLICATE',
  'AMBIGUOUS_CARD',
  'ARCHIVED_CARD',
  'IDENTITY_CONFLICT',
  'NUMBER_CELL_LOOKALIKE',
  'INACTIVE_REFERENCE',
] as const;
export type RowProblemKind = (typeof rowProblemKinds)[number];

export const rowActionKinds = [
  'SKIP',
  'SET_TO_FILE',
  'USE_FIRST_ROW',
  'CREATE_NEW_CARD',
  'USE_CARD',
] as const;
export type RowActionKind = (typeof rowActionKinds)[number];

/** `USE_CARD` names the card by its nomenclature number, one of the problem's candidates. */
export type RowAction =
  | { readonly kind: Exclude<RowActionKind, 'USE_CARD'> }
  | { readonly kind: 'USE_CARD'; readonly nomenclatureNumber: string };

/**
 * What an import does with a card already in the registry, unless told otherwise per row. The
 * file and the registry are two versions of one fact, so their quantities are never added:
 * `SKIP` keeps the registry's, `SET_TO_FILE` makes the registry equal to the file.
 */
export type ExistingCardPolicy = 'SKIP' | 'SET_TO_FILE';

/**
 * `fallback` is the action when no valid decision exists; `POLICY` means the import's
 * `ExistingCardPolicy`. A problem offering only `SKIP` is an error the user can only fix by
 * correcting the value or leaving the row out.
 */
export const rowProblemActions: Readonly<
  Record<
    RowProblemKind,
    {
      readonly allowed: readonly RowActionKind[];
      readonly fallback: 'SKIP' | 'CREATE_NEW_CARD' | 'POLICY';
    }
  >
> = {
  MISSING_VALUE: { allowed: ['SKIP'], fallback: 'SKIP' },
  INVALID_NUMBER: { allowed: ['SKIP'], fallback: 'SKIP' },
  EXISTING_CARD: { allowed: ['SKIP', 'SET_TO_FILE'], fallback: 'POLICY' },
  CONFLICTS_WITH_EARLIER_ROW: { allowed: ['SKIP', 'USE_FIRST_ROW'], fallback: 'SKIP' },
  POSSIBLE_DUPLICATE: { allowed: ['CREATE_NEW_CARD', 'USE_CARD'], fallback: 'CREATE_NEW_CARD' },
  AMBIGUOUS_CARD: { allowed: ['SKIP', 'USE_CARD', 'CREATE_NEW_CARD'], fallback: 'SKIP' },
  ARCHIVED_CARD: { allowed: ['SKIP'], fallback: 'SKIP' },
  IDENTITY_CONFLICT: { allowed: ['SKIP'], fallback: 'SKIP' },
  NUMBER_CELL_LOOKALIKE: { allowed: ['SKIP'], fallback: 'SKIP' },
  INACTIVE_REFERENCE: { allowed: ['SKIP'], fallback: 'SKIP' },
};

/** A decision about one problem of one row (`row` is the Excel row; groups use their first row). */
export type RowDecision = {
  readonly row: number;
  readonly problem: RowProblemKind;
  readonly action: RowAction;
};

export type ReferenceAction =
  | { readonly kind: 'CREATE' }
  | { readonly kind: 'USE_EXISTING'; readonly id: string }
  | { readonly kind: 'SKIP_ROWS' };

/** `name` is the folded name, as `ReferenceProblem.foldedName` reports it. */
export type ReferenceDecision = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly action: ReferenceAction;
};

export type ImportDecisions = {
  readonly rows: readonly RowDecision[];
  readonly references: readonly ReferenceDecision[];
};

export type CardDetails = {
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
};

export type NumberFailureDetail = {
  readonly field: 'PRICE' | 'QUANTITY';
  readonly text: string;
  readonly reason: 'FORMAT' | 'DECIMALS' | 'NOT_POSITIVE';
};

export type RowProblemDetail =
  | { readonly kind: 'MISSING_VALUE'; readonly fields: readonly ImportField[] }
  | { readonly kind: 'INVALID_NUMBER'; readonly failures: readonly NumberFailureDetail[] }
  | {
      readonly kind: 'EXISTING_CARD';
      readonly nomenclatureNumber: string;
      readonly rows: readonly number[];
      readonly fileQuantityMilli: number;
      /** The holder's total (or the card's, when quantities are compared per card). */
      readonly registryQuantityMilli: number;
      /** The part of the placement holder's stock in storage, the only part that can be written off. */
      readonly storageQuantityMilli: number;
      /** File minus registry: positive is received, negative is written off, zero changes nothing. */
      readonly setToFileDeltaMilli: number;
      /** A decrease larger than the quantity in storage: `SET_TO_FILE` cannot apply it. */
      readonly setToFileBlocked: boolean;
      readonly detailsDiffer: {
        readonly file: CardDetails;
        readonly registry: CardDetails;
      } | null;
    }
  | {
      readonly kind: 'CONFLICTS_WITH_EARLIER_ROW';
      readonly nomenclatureNumber: string;
      readonly earlierRow: number;
      readonly file: CardDetails;
      readonly earlier: CardDetails;
    }
  | { readonly kind: 'POSSIBLE_DUPLICATE'; readonly candidates: readonly string[] }
  | { readonly kind: 'AMBIGUOUS_CARD'; readonly candidates: readonly string[] }
  | { readonly kind: 'ARCHIVED_CARD'; readonly nomenclatureNumber: string }
  | {
      /** The row's two numbers name different cards, or one contradicts the card the other names. */
      readonly kind: 'IDENTITY_CONFLICT';
      readonly nomenclatureNumber: string;
      readonly inventoryNumber: string;
      /** The cards involved, by nomenclature number (`Рядок N` for one the file creates unnumbered). */
      readonly candidates: readonly string[];
    }
  | {
      /**
       * A number cell's number that no card has but that equals a card's number once leading
       * zeros are dropped; the user types the number as text (an override) or skips the row.
       */
      readonly kind: 'NUMBER_CELL_LOOKALIKE';
      readonly field: IdentifierField;
      readonly fileNumber: string;
      /** The cards' numbers in `field` that it resembles, e.g. `000125` for `125`. */
      readonly lookalikes: readonly string[];
    }
  | {
      readonly kind: 'INACTIVE_REFERENCE';
      readonly field: ReferenceField;
      readonly name: string;
    };

export type RowProblem = {
  readonly row: number;
  /** The row's nomenclature number, inventory number or name, for the screen. */
  readonly label: string;
  readonly actions: readonly RowActionKind[];
  readonly effective: RowAction;
} & RowProblemDetail;

/** An unknown name in a reference column, shared by every row that uses it. */
export type ReferenceProblem = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly foldedName: string;
  readonly rowCount: number;
  readonly effective: ReferenceAction;
};

/** A decision that no longer applies; `commit` refuses to run while any exists. */
export type RejectedDecisions = {
  readonly rows: readonly number[];
  readonly references: readonly { readonly field: ReferenceField; readonly name: string }[];
};

/** A record the plan points to: one that exists, or the `index`-th the import will create. */
export type PlannedRef =
  | { readonly kind: 'EXISTING'; readonly id: string }
  | { readonly kind: 'NEW'; readonly index: number };

export type NewReference = { readonly field: ReferenceField; readonly name: string };

/**
 * A card to create; a `null` nomenclature number means the use case generates one. The inventory
 * number is the file's, already checked to be free among registry cards and the file's own.
 */
export type NewCard = {
  readonly nomenclatureNumber: string | null;
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly sheet: string | null;
  readonly book: PlannedRef | null;
  readonly category: PlannedRef | null;
  readonly source: PlannedRef | null;
};

export type ReceiptLine = { readonly card: PlannedRef; readonly quantityMilli: number };

/** One posted receipt: everything arriving at one place and person. */
export type Receipt = {
  readonly location: PlannedRef;
  readonly person: PlannedRef | null;
  readonly lines: readonly ReceiptLine[];
};

/**
 * `receipts` post new stock at a holder; `writeOffs` take stock out of a holder's storage share
 * (the `Receipt` shape, with the holder as the source) and only ever name cards and holders that
 * already exist.
 */
export type ImportPlan = {
  readonly newReferences: readonly NewReference[];
  readonly newCards: readonly NewCard[];
  readonly receipts: readonly Receipt[];
  readonly writeOffs: readonly Receipt[];
};

export type ImportTotals = {
  readonly rowsRead: number;
  readonly rowsImported: number;
  readonly rowsSkipped: number;
  /** Rows folded into another line of the same card and holder. */
  readonly rowsMerged: number;
  readonly newCards: number;
  readonly generatedNumbers: number;
  /** Cards of the registry that `SET_TO_FILE` raises, and ones it lowers. */
  readonly existingCardsIncreased: number;
  readonly existingCardsDecreased: number;
  readonly writeOffs: number;
  readonly receipts: number;
  readonly newReferences: number;
  readonly possibleDuplicates: number;
};

export type ResolvedImport = {
  readonly problems: readonly RowProblem[];
  readonly referenceProblems: readonly ReferenceProblem[];
  readonly rejectedDecisions: RejectedDecisions;
  readonly plan: ImportPlan;
  readonly totals: ImportTotals;
};
