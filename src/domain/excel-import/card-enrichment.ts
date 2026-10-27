/**
 * Decides which empty attributes of registry cards an import fills, from what the file's rows
 * offer and the user's decisions. Pure; `resolveImport` gathers the offers and calls it.
 *
 * Only an empty field of an active registry card is filled; a filled one is never touched. All
 * offers for one card form one package, whatever holders or repeated rows they came from. Equal
 * values agree; different values for one field, a name that only a deactivated record has, or an
 * inventory number another card has or would take are conflicts, and a package with a conflict
 * can only be skipped. A conflict-free package is added unless the user skips it. A decision must
 * carry the package's fingerprint, so a decision reviewed against other values is rejected.
 */
import { foldName } from './import-cell';
import {
  enrichableFields,
  type CardEnrichmentAction,
  type CardEnrichmentChange,
  type CardEnrichmentConflict,
  type CardEnrichmentDecision,
  type CardEnrichmentProposal,
  type EnrichableField,
} from './import-problems';
import type { ResolvedReference } from './import-references';
import type { CardAttributes, MatchableCard, RegistryCard } from './statement-matching';

/**
 * A value one row offers for one field. `TEXT` is an inventory number or a sheet; `REFERENCE` is
 * a name resolved to a record (`title` is how the screen names it); `INACTIVE_REFERENCE` is a
 * name only a deactivated record has. Names compare folded, texts exactly.
 */
export type OfferedValue =
  | { readonly kind: 'TEXT'; readonly text: string }
  | {
      readonly kind: 'REFERENCE';
      readonly name: string;
      readonly target: ResolvedReference;
      readonly title: string;
    }
  | { readonly kind: 'INACTIVE_REFERENCE'; readonly name: string };

/** What one row that reached a registry card says about one of its fields; blank cells offer nothing. */
export type EnrichmentOffer = {
  readonly cardId: string;
  readonly row: number;
  readonly field: EnrichableField;
  readonly value: OfferedValue;
};

export type CardEnrichmentInput = {
  /** Every card of the registry: the offered cards and the holders of inventory numbers. */
  readonly cards: readonly RegistryCard[];
  readonly offers: readonly EnrichmentOffer[];
  /** Inventory numbers the cards this import creates take, with the label the screen names them by. */
  readonly plannedInventoryNumbers: readonly {
    readonly inventoryNumber: string;
    readonly label: string;
  }[];
  readonly decisions: readonly CardEnrichmentDecision[];
};

/** An added package as the plan needs it; a `null` field stays as it is. */
export type PlannedEnrichment = {
  readonly cardId: string;
  readonly inventoryNumber: string | null;
  readonly sheet: string | null;
  readonly book: ResolvedReference | null;
  readonly category: ResolvedReference | null;
  readonly source: ResolvedReference | null;
};

export type CardEnrichmentResolution = {
  /** One per card with at least one offer for an empty field, in the order of their first rows. */
  readonly proposals: readonly CardEnrichmentProposal[];
  /** The packages whose effective action is `ADD`, in the same order. */
  readonly planned: readonly PlannedEnrichment[];
  /** Cards named by a decision that is unknown, stale, repeated or an `ADD` of a conflict. */
  readonly rejected: readonly string[];
};

/** What deciding whether a card's field may be filled needs to know about the card. */
export type EnrichableCard = Pick<MatchableCard, 'isActive' | 'inventoryNumber'> & CardAttributes;

const isEmpty: Readonly<Record<EnrichableField, (card: EnrichableCard) => boolean>> = {
  INVENTORY_NUMBER: (card) => (card.inventoryNumber ?? '') === '',
  BOOK: (card) => card.bookId === null,
  SHEET: (card) => (card.sheet ?? '').trim() === '',
  CATEGORY: (card) => card.categoryId === null,
  SOURCE: (card) => card.sourceId === null,
};

/** Whether an import may fill `field` of `card`: it is active and the field is empty. */
export function isEnrichable(card: EnrichableCard, field: EnrichableField): boolean {
  return card.isActive && isEmpty[field](card);
}

/** One distinct value of one field of one card, with every row that offers it. */
type OfferedGroup = {
  readonly key: string;
  readonly first: EnrichmentOffer;
  readonly rows: number[];
};

type Package = {
  readonly card: RegistryCard;
  readonly fields: Map<EnrichableField, Map<string, OfferedGroup>>;
  firstRow: number;
};

function keyOf(value: OfferedValue): string {
  return value.kind === 'TEXT' ? value.text : foldName(value.name);
}

function shownOf(value: OfferedValue): string {
  switch (value.kind) {
    case 'TEXT':
      return value.text;
    case 'REFERENCE':
      return value.title;
    case 'INACTIVE_REFERENCE':
      return value.name;
  }
}

const byRows = (left: OfferedGroup, right: OfferedGroup): number =>
  Math.min(...left.rows) - Math.min(...right.rows) || (left.key < right.key ? -1 : 1);

/** 64-bit FNV-1a of the text's UTF-16 units, as 16 hex digits. */
function fnv1a64(text: string): string {
  const mask = 0xffffffffffffffffn;
  let hash = 0xcbf29ce484222325n;
  for (let position = 0; position < text.length; position += 1) {
    hash ^= BigInt(text.charCodeAt(position));
    hash = (hash * 0x100000001b3n) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/** The package's canonical signature: fields in a fixed order, values by key, rows ascending. */
function fingerprintOf(enrichment: Package): string {
  const fields = enrichableFields.flatMap((field) => {
    const groups = enrichment.fields.get(field);
    if (groups === undefined) return [];
    const values = [...groups.values()]
      .map((group) => [group.key, [...group.rows].sort((left, right) => left - right)] as const)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return [[field, values] as const];
  });
  return fnv1a64(JSON.stringify([enrichment.card.id, fields]));
}

function gather(input: CardEnrichmentInput): Package[] {
  const cards = new Map(input.cards.map((card) => [card.id, card]));
  const packages = new Map<string, Package>();
  for (const offer of input.offers) {
    const card = cards.get(offer.cardId);
    if (card === undefined || !isEnrichable(card, offer.field)) continue;
    const enrichment = packages.get(card.id) ?? { card, fields: new Map(), firstRow: offer.row };
    enrichment.firstRow = Math.min(enrichment.firstRow, offer.row);
    const groups = enrichment.fields.get(offer.field) ?? new Map<string, OfferedGroup>();
    const key = keyOf(offer.value);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { key, first: offer, rows: [offer.row] });
    } else {
      if (!group.rows.includes(offer.row)) group.rows.push(offer.row);
      if (offer.row < group.first.row) groups.set(key, { ...group, first: offer });
    }
    enrichment.fields.set(offer.field, groups);
    packages.set(card.id, enrichment);
  }
  return [...packages.values()].sort(
    (left, right) => left.firstRow - right.firstRow || (left.card.id < right.card.id ? -1 : 1),
  );
}

/** Who else has or would take each inventory number: registry cards, new cards, other packages. */
function inventoryClaims(
  input: CardEnrichmentInput,
  packages: readonly Package[],
): ReadonlyMap<string, readonly { readonly cardId: string | null; readonly label: string }[]> {
  const claims = new Map<string, { cardId: string | null; label: string }[]>();
  const claim = (number: string, cardId: string | null, label: string): void => {
    const list = claims.get(number) ?? [];
    list.push({ cardId, label });
    claims.set(number, list);
  };
  for (const card of input.cards) {
    if (card.inventoryNumber !== null && card.inventoryNumber !== '') {
      claim(card.inventoryNumber, card.id, card.nomenclatureNumber);
    }
  }
  for (const planned of input.plannedInventoryNumbers) {
    claim(planned.inventoryNumber, null, planned.label);
  }
  for (const enrichment of packages) {
    for (const key of enrichment.fields.get('INVENTORY_NUMBER')?.keys() ?? []) {
      claim(key, enrichment.card.id, enrichment.card.nomenclatureNumber);
    }
  }
  return claims;
}

type Assessed = {
  readonly enrichment: Package;
  readonly changes: readonly CardEnrichmentChange[];
  readonly conflicts: readonly CardEnrichmentConflict[];
  readonly fingerprint: string;
};

function assess(enrichment: Package, claims: ReturnType<typeof inventoryClaims>): Assessed {
  const changes: CardEnrichmentChange[] = [];
  const conflicts: CardEnrichmentConflict[] = [];
  for (const field of enrichableFields) {
    const groups = [...(enrichment.fields.get(field)?.values() ?? [])].sort(byRows);
    const [only] = groups;
    if (only === undefined) continue;
    const rows = (group: OfferedGroup) => [...group.rows].sort((left, right) => left - right);
    if (groups.length > 1) {
      conflicts.push({
        kind: 'DIFFERENT_VALUES',
        field,
        values: groups.map((group) => ({ value: shownOf(group.first.value), rows: rows(group) })),
      });
      continue;
    }
    if (only.first.value.kind === 'INACTIVE_REFERENCE') {
      conflicts.push({
        kind: 'INACTIVE_REFERENCE',
        field,
        name: only.first.value.name,
        rows: rows(only),
      });
      continue;
    }
    changes.push({ field, from: null, to: shownOf(only.first.value), sourceRows: rows(only) });
    if (field !== 'INVENTORY_NUMBER') continue;
    const holders = [
      ...new Set(
        (claims.get(only.key) ?? [])
          .filter((holder) => holder.cardId !== enrichment.card.id)
          .map((holder) => holder.label),
      ),
    ];
    if (holders.length > 0) {
      conflicts.push({ kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: only.key, holders });
    }
  }
  return { enrichment, changes, conflicts, fingerprint: fingerprintOf(enrichment) };
}

function plannedOf(assessed: Assessed): PlannedEnrichment {
  const valueOf = (field: EnrichableField): OfferedValue | null => {
    if (!assessed.changes.some((change) => change.field === field)) return null;
    const [group] = assessed.enrichment.fields.get(field)?.values() ?? [];
    return group === undefined ? null : group.first.value;
  };
  const text = (field: EnrichableField): string | null => {
    const value = valueOf(field);
    return value?.kind === 'TEXT' ? value.text : null;
  };
  const reference = (field: EnrichableField): ResolvedReference | null => {
    const value = valueOf(field);
    return value?.kind === 'REFERENCE' ? value.target : null;
  };
  return {
    cardId: assessed.enrichment.card.id,
    inventoryNumber: text('INVENTORY_NUMBER'),
    sheet: text('SHEET'),
    book: reference('BOOK'),
    category: reference('CATEGORY'),
    source: reference('SOURCE'),
  };
}

export function resolveCardEnrichments(input: CardEnrichmentInput): CardEnrichmentResolution {
  const packages = gather(input);
  const claims = inventoryClaims(input, packages);
  const assessed = packages.map((enrichment) => assess(enrichment, claims));
  const byCard = new Map(assessed.map((entry) => [entry.enrichment.card.id, entry]));

  const decisionCount = new Map<string, number>();
  for (const decision of input.decisions) {
    decisionCount.set(decision.cardId, (decisionCount.get(decision.cardId) ?? 0) + 1);
  }
  const valid = new Map<string, CardEnrichmentAction>();
  const rejected = new Set<string>();
  for (const decision of input.decisions) {
    const entry = byCard.get(decision.cardId);
    const isValid =
      decisionCount.get(decision.cardId) === 1 &&
      entry !== undefined &&
      entry.fingerprint === decision.fingerprint &&
      (decision.action === 'SKIP' || entry.conflicts.length === 0);
    if (isValid) valid.set(decision.cardId, decision.action);
    else rejected.add(decision.cardId);
  }

  const proposals: CardEnrichmentProposal[] = [];
  const planned: PlannedEnrichment[] = [];
  for (const entry of assessed) {
    const { card } = entry.enrichment;
    const decided = valid.get(card.id);
    const effective: CardEnrichmentAction =
      entry.conflicts.length > 0 ? 'SKIP' : (decided ?? 'ADD');
    proposals.push({
      cardId: card.id,
      nomenclatureNumber: card.nomenclatureNumber,
      inventoryNumber: card.inventoryNumber,
      name: card.name,
      changes: entry.changes,
      conflicts: entry.conflicts,
      fingerprint: entry.fingerprint,
      effective,
      decided: decided !== undefined,
    });
    if (effective === 'ADD') planned.push(plannedOf(entry));
  }
  return { proposals, planned, rejected: [...rejected] };
}
