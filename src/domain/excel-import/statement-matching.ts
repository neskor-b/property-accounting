/**
 * The one place that decides which card a statement row means. Reconciliation and import both
 * call `CardIndex.match`, so a file is read the same way by both and the rule is never copied.
 *
 * Numbers are compared exactly (the reader only trims them). A row with either number means the
 * card that number names, and the other number must not contradict it: when both name cards they
 * must name the same one, and a number the index does not know is accepted only where that card's
 * field is empty (a registry card always has an nomenclature number). Anything else is an
 * `IDENTITY_CONFLICT` naming both numbers and the cards involved, never an arbitrary pick. An
 * archived card is reported, never matched. An unknown number is never traded for a name match.
 * Only a row with neither number means the active cards of the same folded name, narrowed by unit
 * and price when the row has them: none is `NOT_FOUND`, one is `FOUND`, several is `AMBIGUOUS`.
 */
import { foldName } from './import-cell';
import type { CatalogReference, ReferenceField } from './import-fields';

/** A card the index can match: one from the registry, or one an import is about to create. */
export type MatchableCard = {
  readonly id: string;
  /** `''` only for a card the file creates without one; the use case generates it on commit. */
  readonly nomenclatureNumber: string;
  readonly inventoryNumber: string | null;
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
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly priceMinor: number | null;
};

export type CardMatch =
  | { readonly kind: 'FOUND'; readonly card: MatchableCard }
  | { readonly kind: 'ARCHIVED'; readonly card: MatchableCard }
  | { readonly kind: 'NOT_FOUND'; readonly similar: readonly MatchableCard[] }
  | { readonly kind: 'AMBIGUOUS'; readonly candidates: readonly MatchableCard[] }
  | {
      readonly kind: 'IDENTITY_CONFLICT';
      readonly nomenclatureNumber: string;
      readonly inventoryNumber: string;
      /** The cards the numbers name, the nomenclature number's first; one when only one is known. */
      readonly candidates: readonly MatchableCard[];
    };

export class CardIndex {
  private readonly byId = new Map<string, MatchableCard>();
  private readonly byNomenclatureNumber = new Map<string, string>();
  private readonly byInventoryNumber = new Map<string, string>();
  private readonly activeByName = new Map<string, string[]>();

  public constructor(cards: readonly MatchableCard[]) {
    for (const card of cards) this.add(card);
  }

  /**
   * Registers a card; the index is how a file's own earlier rows become matchable. Adding a card
   * again under the same id replaces it, which is how a card the file creates gains the inventory
   * number of a later row. A card without an nomenclature number is never matched by name.
   */
  public add(card: MatchableCard): void {
    const isNew = !this.byId.has(card.id);
    this.byId.set(card.id, card);
    if (card.nomenclatureNumber !== '')
      this.byNomenclatureNumber.set(card.nomenclatureNumber, card.id);
    if (card.inventoryNumber !== null) this.byInventoryNumber.set(card.inventoryNumber, card.id);
    if (!isNew || !card.isActive || card.nomenclatureNumber === '') return;
    const key = foldName(card.name);
    const sameName = this.activeByName.get(key) ?? [];
    sameName.push(card.id);
    this.activeByName.set(key, sameName);
  }

  /** `NOT_FOUND.similar` names active cards of the same name when the numbers are unknown. */
  public match(identity: StatementIdentity): CardMatch {
    const { nomenclatureNumber, inventoryNumber } = identity;
    if (nomenclatureNumber === '' && inventoryNumber === '') return this.matchByName(identity);
    const byNomenclature = this.find(this.byNomenclatureNumber, nomenclatureNumber);
    const byInventory = this.find(this.byInventoryNumber, inventoryNumber);
    const conflict = (candidates: readonly MatchableCard[]): CardMatch => ({
      kind: 'IDENTITY_CONFLICT',
      nomenclatureNumber,
      inventoryNumber,
      candidates,
    });
    if (byNomenclature !== undefined && byInventory !== undefined) {
      return byNomenclature.id === byInventory.id
        ? found(byNomenclature)
        : conflict([byNomenclature, byInventory]);
    }
    if (byNomenclature !== undefined) {
      return inventoryNumber !== '' && byNomenclature.inventoryNumber !== null
        ? conflict([byNomenclature])
        : found(byNomenclature);
    }
    if (byInventory !== undefined) {
      return nomenclatureNumber !== '' ? conflict([byInventory]) : found(byInventory);
    }
    return {
      kind: 'NOT_FOUND',
      similar: this.sameKey({ name: identity.name, unit: '', priceMinor: null }),
    };
  }

  /** Active cards of the same folded name, narrowed by unit and price when they are given. */
  public sameKey(
    identity: Pick<StatementIdentity, 'name' | 'unit' | 'priceMinor'>,
  ): readonly MatchableCard[] {
    const sameName = (this.activeByName.get(foldName(identity.name)) ?? []).flatMap((id) => {
      const card = this.byId.get(id);
      return card === undefined ? [] : [card];
    });
    return sameName.filter(
      (card) =>
        (identity.unit === '' || foldName(card.unit) === foldName(identity.unit)) &&
        (identity.priceMinor === null || card.unitPriceMinor === identity.priceMinor),
    );
  }

  private find(numbers: ReadonlyMap<string, string>, number: string): MatchableCard | undefined {
    if (number === '') return undefined;
    const id = numbers.get(number);
    return id === undefined ? undefined : this.byId.get(id);
  }

  private matchByName(identity: StatementIdentity): CardMatch {
    const candidates = this.sameKey(identity);
    const [only] = candidates;
    if (only === undefined) return { kind: 'NOT_FOUND', similar: [] };
    return candidates.length === 1
      ? { kind: 'FOUND', card: only }
      : { kind: 'AMBIGUOUS', candidates };
  }
}

function found(card: MatchableCard): CardMatch {
  return card.isActive ? { kind: 'FOUND', card } : { kind: 'ARCHIVED', card };
}
