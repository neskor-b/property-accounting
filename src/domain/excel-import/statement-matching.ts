/**
 * The one place that decides which card a statement row means. Reconciliation and import both
 * call `CardIndex.match`, so a file is read the same way by both and the rule is never copied.
 *
 * Numbers are compared exactly (the reader only trims them). A row with either number means the
 * card that number names, and the other number must not contradict it: when both name cards they
 * must name the same one, and a number the index does not know is accepted only where that card's
 * field is empty (a registry card always has an nomenclature number; a card the file creates may
 * lack either). Anything else is an `IDENTITY_CONFLICT` naming both numbers and the cards
 * involved, never an arbitrary pick. An archived card is reported, never matched. An unknown
 * number is never traded for a name match.
 *
 * A number read from a number cell has lost any leading zeros the cell only displayed. When such a
 * number is unknown but equals a card's number of the same field once leading zeros are dropped,
 * the row is a `NUMBER_CELL_LOOKALIKE`: neither matched to that card nor taken as a new number.
 * Only a row with neither number means the active cards of the same folded name, narrowed by unit
 * and price when the row has them: none is `NOT_FOUND`, one is `FOUND`, several is `AMBIGUOUS`.
 */
import { foldName } from './import-cell';
import {
  identifierFields,
  type CatalogReference,
  type IdentifierField,
  type ReferenceField,
} from './import-fields';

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
 * A registry card's optional attributes an import may fill when they are empty; `null` (or a blank
 * sheet) is empty. The inventory number, the other such attribute, is on `MatchableCard`.
 */
export type CardAttributes = {
  readonly sheet: string | null;
  readonly bookId: string | null;
  readonly categoryId: string | null;
  readonly sourceId: string | null;
};

/** A card of the registry: matchable, with the attributes an import may fill. */
export type RegistryCard = MatchableCard & CardAttributes;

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
  readonly cards: readonly RegistryCard[];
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
  /** The numbers the file holds in number cells rather than text cells (never a typed override). */
  readonly numberCellFields: readonly IdentifierField[];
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
    }
  | {
      readonly kind: 'NUMBER_CELL_LOOKALIKE';
      readonly field: IdentifierField;
      /** The number as the number cell gave it. */
      readonly fileNumber: string;
      /** Active or archived cards whose number in `field` differs from it only by leading zeros. */
      readonly candidates: readonly MatchableCard[];
    };

/** A card's number in one identifier field; `''` when the card has none. */
function numberOf(card: MatchableCard, field: IdentifierField): string {
  return field === 'NOMENCLATURE_NUMBER' ? card.nomenclatureNumber : (card.inventoryNumber ?? '');
}

/** The number with its leading zeros dropped; a number of zeros alone keeps one. */
function withoutLeadingZeros(number: string): string {
  return number.replace(/^0+(?=.)/u, '');
}

export class CardIndex {
  private readonly byId = new Map<string, MatchableCard>();
  private readonly byNumber: Record<IdentifierField, Map<string, string>> = {
    NOMENCLATURE_NUMBER: new Map(),
    INVENTORY_NUMBER: new Map(),
  };
  private readonly byNumberWithoutZeros: Record<IdentifierField, Map<string, string[]>> = {
    NOMENCLATURE_NUMBER: new Map(),
    INVENTORY_NUMBER: new Map(),
  };
  private readonly activeByName = new Map<string, string[]>();
  private readonly namedIds = new Set<string>();

  public constructor(cards: readonly MatchableCard[]) {
    for (const card of cards) this.add(card);
  }

  /**
   * Registers a card; the index is how a file's own earlier rows become matchable. Adding a card
   * again under the same id replaces it, which is how a card the file creates gains a number of a
   * later row. A card without an nomenclature number is not matched by name until it gets one.
   */
  public add(card: MatchableCard): void {
    this.byId.set(card.id, card);
    for (const field of identifierFields) {
      const number = numberOf(card, field);
      if (number === '') continue;
      this.byNumber[field].set(number, card.id);
      const key = withoutLeadingZeros(number);
      const lookalikes = this.byNumberWithoutZeros[field].get(key) ?? [];
      if (!lookalikes.includes(card.id)) lookalikes.push(card.id);
      this.byNumberWithoutZeros[field].set(key, lookalikes);
    }
    if (this.namedIds.has(card.id) || !card.isActive || card.nomenclatureNumber === '') return;
    this.namedIds.add(card.id);
    const key = foldName(card.name);
    const sameName = this.activeByName.get(key) ?? [];
    sameName.push(card.id);
    this.activeByName.set(key, sameName);
  }

  /** `NOT_FOUND.similar` names active cards of the same name when the numbers are unknown. */
  public match(identity: StatementIdentity): CardMatch {
    const { nomenclatureNumber, inventoryNumber } = identity;
    if (nomenclatureNumber === '' && inventoryNumber === '') return this.matchByName(identity);
    const byNomenclature = this.find('NOMENCLATURE_NUMBER', nomenclatureNumber);
    const byInventory = this.find('INVENTORY_NUMBER', inventoryNumber);
    const lookalike = this.lookalikeOf(identity, { byNomenclature, byInventory });
    if (lookalike !== null) return lookalike;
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
      return nomenclatureNumber !== '' && byInventory.nomenclatureNumber !== ''
        ? conflict([byInventory])
        : found(byInventory);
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

  private find(field: IdentifierField, number: string): MatchableCard | undefined {
    if (number === '') return undefined;
    const id = this.byNumber[field].get(number);
    return id === undefined ? undefined : this.byId.get(id);
  }

  /** The first number-cell number with no exact card but a card equal to it up to leading zeros. */
  private lookalikeOf(
    identity: StatementIdentity,
    exact: {
      readonly byNomenclature: MatchableCard | undefined;
      readonly byInventory: MatchableCard | undefined;
    },
  ): CardMatch | null {
    const found: Record<IdentifierField, MatchableCard | undefined> = {
      NOMENCLATURE_NUMBER: exact.byNomenclature,
      INVENTORY_NUMBER: exact.byInventory,
    };
    const numbers: Record<IdentifierField, string> = {
      NOMENCLATURE_NUMBER: identity.nomenclatureNumber,
      INVENTORY_NUMBER: identity.inventoryNumber,
    };
    for (const field of identity.numberCellFields) {
      const fileNumber = numbers[field];
      if (fileNumber === '' || found[field] !== undefined) continue;
      const candidates = (
        this.byNumberWithoutZeros[field].get(withoutLeadingZeros(fileNumber)) ?? []
      ).flatMap((id) => {
        const card = this.byId.get(id);
        return card === undefined ? [] : [card];
      });
      if (candidates.length > 0) {
        return { kind: 'NUMBER_CELL_LOOKALIKE', field, fileNumber, candidates };
      }
    }
    return null;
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
