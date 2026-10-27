/**
 * The one place that decides which card a statement row means. Reconciliation and import both
 * call `CardIndex.match`, so a file is read the same way by both and the rule is never copied.
 *
 * A row with an nomenclature number means exactly the card with that number (an archived card is
 * reported, never matched). A row without one means the active cards of the same folded name,
 * narrowed by unit and price when the row has them: none is `NOT_FOUND`, one is `FOUND`, several
 * is `AMBIGUOUS`. Different numbers with the same name and price are never merged here.
 */
import { foldName } from './import-cell';
import type { CatalogReference, ReferenceField } from './import-fields';

/** A card the index can match: one from the registry, or one an import is about to create. */
export type MatchableCard = {
  readonly id: string;
  readonly nomenclatureNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly isActive: boolean;
  readonly origin: 'REGISTRY' | 'FILE';
  /** The Excel row that introduced a `FILE` card; `null` for registry cards. */
  readonly firstRow: number | null;
};

/**
 * A holder's stock of one card: the total of all its shares, and the part of it in storage (the
 * share without a service date), which is the only part an import may write off.
 */
export type HolderBalance = {
  readonly cardId: string;
  readonly locationId: string;
  readonly personId: string | null;
  readonly quantityMilli: number;
  readonly storageQuantityMilli: number;
};

/** Everything the registry offers a statement to be compared with. */
export type StatementCatalog = {
  readonly cards: readonly MatchableCard[];
  readonly holders: readonly HolderBalance[];
  readonly references: Readonly<Record<ReferenceField, readonly CatalogReference[]>>;
};

/** What a row says about its card; `''` means the file does not say. */
export type StatementIdentity = {
  readonly nomenclatureNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly priceMinor: number | null;
};

export type CardMatch =
  | { readonly kind: 'FOUND'; readonly card: MatchableCard }
  | { readonly kind: 'ARCHIVED'; readonly card: MatchableCard }
  | { readonly kind: 'NOT_FOUND'; readonly similar: readonly MatchableCard[] }
  | { readonly kind: 'AMBIGUOUS'; readonly candidates: readonly MatchableCard[] };

export class CardIndex {
  private readonly byNumber = new Map<string, MatchableCard>();
  private readonly activeByName = new Map<string, MatchableCard[]>();

  public constructor(cards: readonly MatchableCard[]) {
    for (const card of cards) this.add(card);
  }

  /** Registers a card; the index is how a file's own earlier rows become matchable. */
  public add(card: MatchableCard): void {
    this.byNumber.set(card.nomenclatureNumber, card);
    if (!card.isActive) return;
    const key = foldName(card.name);
    const sameName = this.activeByName.get(key) ?? [];
    sameName.push(card);
    this.activeByName.set(key, sameName);
  }

  /** `NOT_FOUND.similar` names active cards of the same name when the number is unknown. */
  public match(identity: StatementIdentity): CardMatch {
    if (identity.nomenclatureNumber !== '') {
      const card = this.byNumber.get(identity.nomenclatureNumber);
      if (card === undefined) {
        const similar = this.sameKey({ name: identity.name, unit: '', priceMinor: null });
        return { kind: 'NOT_FOUND', similar };
      }
      return card.isActive ? { kind: 'FOUND', card } : { kind: 'ARCHIVED', card };
    }
    const candidates = this.sameKey(identity);
    const [only] = candidates;
    if (only === undefined) return { kind: 'NOT_FOUND', similar: [] };
    return candidates.length === 1
      ? { kind: 'FOUND', card: only }
      : { kind: 'AMBIGUOUS', candidates };
  }

  /** Active cards of the same folded name, narrowed by unit and price when they are given. */
  public sameKey(
    identity: Pick<StatementIdentity, 'name' | 'unit' | 'priceMinor'>,
  ): readonly MatchableCard[] {
    const sameName = this.activeByName.get(foldName(identity.name)) ?? [];
    return sameName.filter(
      (card) =>
        (identity.unit === '' || foldName(card.unit) === foldName(identity.unit)) &&
        (identity.priceMinor === null || card.unitPriceMinor === identity.priceMinor),
    );
  }
}
