/**
 * Compares a statement with the registry without writing anything. Rows are matched to cards by
 * `CardIndex` and grouped by card (and by holder, when the place or person comes from a column);
 * each group's file quantity is set against the registry's. A card the file never mentions is
 * reported separately and is not an error: the file may be a partial statement.
 */
import { foldName } from './import-cell';
import { isHolderLevel, type ColumnMapping } from './import-fields';
import {
  CardIndex,
  type CardMatch,
  type HolderBalance,
  type MatchableCard,
  type StatementCatalog,
  type StatementIdentity,
} from './statement-matching';
import { identityOf, type StatementRow } from './statement-rows';

export type ReconcileStatus =
  | 'MATCH'
  | 'FILE_MORE'
  | 'SYSTEM_MORE'
  | 'ONLY_IN_FILE'
  | 'AMBIGUOUS'
  | 'ARCHIVED'
  | 'IDENTITY_CONFLICT'
  | 'NUMBER_CELL_LOOKALIKE';

export type ReconcileLine = {
  readonly status: ReconcileStatus;
  /** The card's number, or the file's when the card is unknown; `''` when neither has one. */
  readonly nomenclatureNumber: string;
  /** The card's inventory number, or the file's when the card is unknown; `''` when none. */
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly holder: { readonly location: string; readonly person: string } | null;
  readonly fileQuantityMilli: number;
  readonly systemQuantityMilli: number;
  /** File minus registry. */
  readonly differenceMilli: number;
  readonly rows: readonly number[];
  readonly nameDiffers: boolean;
  /** Numbers of active cards with the same name when the file's number is unknown. */
  readonly similar: readonly string[];
  /**
   * Numbers of the cards a row without a number could mean, that its numbers contradict, or whose
   * number a number cell resembles up to leading zeros.
   */
  readonly candidates: readonly string[];
};

export type UnreadableRow = {
  readonly row: number;
  readonly label: string;
  readonly reason: 'MISSING_IDENTITY' | 'MISSING_QUANTITY' | 'INVALID_QUANTITY';
};

/** Quantities are never added across units, so totals are kept per unit. */
export type UnitTotals = {
  readonly unit: string;
  readonly fileQuantityMilli: number;
  readonly systemQuantityMilli: number;
  readonly differenceMilli: number;
};

export type ReconcileCounts = {
  readonly matched: number;
  readonly fileMore: number;
  readonly systemMore: number;
  readonly onlyInFile: number;
  readonly ambiguous: number;
  readonly archived: number;
  readonly conflicts: number;
  readonly numberCellLookalikes: number;
  readonly duplicatedInFile: number;
};

export type RegistryOnlyCard = {
  readonly nomenclatureNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly quantityMilli: number;
};

export type ReconcileResult = {
  readonly lines: readonly ReconcileLine[];
  readonly totals: readonly UnitTotals[];
  readonly counts: ReconcileCounts;
  readonly duplicates: readonly { readonly label: string; readonly rows: readonly number[] }[];
  readonly registryOnly: readonly RegistryOnlyCard[];
  readonly unreadable: readonly UnreadableRow[];
};

type Holder = {
  readonly key: string;
  readonly location: string;
  readonly person: string;
  readonly locationId: string | null;
  readonly personId: string | null;
  /** The file does not say the place / the person, so any holder fits. */
  readonly locationAny: boolean;
  readonly personAny: boolean;
  /** Every place and person the row names exists in the registry. */
  readonly known: boolean;
};

type Group = {
  readonly match: CardMatch;
  readonly identity: StatementIdentity;
  readonly holder: Holder | null;
  readonly rows: number[];
  fileQuantityMilli: number;
};

function findReference(
  list: readonly { readonly id: string; readonly name: string }[],
  text: string,
): { readonly id: string } | undefined {
  const folded = foldName(text);
  return list.find((reference) => foldName(reference.name) === folded);
}

function holderOf(row: StatementRow, mapping: ColumnMapping, catalog: StatementCatalog): Holder {
  const locationText = row.values.LOCATION;
  const personText = row.values.PERSON;
  const location =
    locationText === '' ? undefined : findReference(catalog.references.LOCATION, locationText);
  const person =
    personText === '' ? undefined : findReference(catalog.references.PERSON, personText);
  return {
    key: `${foldName(locationText)}|${foldName(personText)}`,
    location: locationText,
    person: personText,
    locationId: location?.id ?? null,
    personId: person?.id ?? null,
    locationAny: mapping.LOCATION.kind === 'NONE' || locationText === '',
    personAny: mapping.PERSON.kind === 'NONE',
    known:
      (locationText === '' || location !== undefined) &&
      (personText === '' || person !== undefined),
  };
}

function holderMatches(balance: HolderBalance, holder: Holder): boolean {
  return (
    (holder.locationAny || balance.locationId === holder.locationId) &&
    (holder.personAny || balance.personId === holder.personId)
  );
}

function sum(balances: readonly HolderBalance[]): number {
  return balances.reduce((total, balance) => total + balance.quantityMilli, 0);
}

function labelOf(identity: StatementIdentity): string {
  return identity.nomenclatureNumber || identity.inventoryNumber || identity.name;
}

function identityKey(identity: StatementIdentity): string {
  return [
    identity.nomenclatureNumber,
    identity.inventoryNumber,
    foldName(identity.name),
    foldName(identity.unit),
    identity.priceMinor ?? '',
  ].join('|');
}

/** Whether a status's quantities enter the per-unit totals: only lines that reached one card. */
const countedStatuses: Readonly<Record<ReconcileStatus, boolean>> = {
  MATCH: true,
  FILE_MORE: true,
  SYSTEM_MORE: true,
  ONLY_IN_FILE: true,
  AMBIGUOUS: false,
  ARCHIVED: false,
  IDENTITY_CONFLICT: false,
  NUMBER_CELL_LOOKALIKE: false,
};

function groupTarget(match: CardMatch, identity: StatementIdentity): string {
  if (match.kind === 'FOUND' || match.kind === 'ARCHIVED') return `card:${match.card.id}`;
  return `${match.kind}:${identityKey(identity)}`;
}

/** What every line of a group shares, before the card (if any) is known. */
function baseOf(group: Group) {
  const { holder } = group;
  return {
    holder: holder === null ? null : { location: holder.location, person: holder.person },
    fileQuantityMilli: group.fileQuantityMilli,
    rows: group.rows,
    similar: [] as readonly string[],
    candidates: [] as readonly string[],
    nameDiffers: false,
  };
}

/** Reconciles parsed rows with the catalog; never writes. Unreadable rows are listed, not thrown. */
export function reconcileStatement(input: {
  readonly rows: readonly StatementRow[];
  readonly mapping: ColumnMapping;
  readonly catalog: StatementCatalog;
}): ReconcileResult {
  const { catalog, mapping } = input;
  const index = new CardIndex(catalog.cards);
  const holderLevel = isHolderLevel(mapping);
  const balancesOf = new Map<string, HolderBalance[]>();
  for (const balance of catalog.holders) {
    const list = balancesOf.get(balance.cardId) ?? [];
    list.push(balance);
    balancesOf.set(balance.cardId, list);
  }
  const unreadable: UnreadableRow[] = [];
  const groups = new Map<string, Group>();

  for (const row of input.rows) {
    const identity = identityOf(row);
    const label = labelOf(identity);
    if (label === '') {
      unreadable.push({ row: row.row, label: `Рядок ${row.row}`, reason: 'MISSING_IDENTITY' });
      continue;
    }
    if (row.issues.some((issue) => issue.field === 'QUANTITY')) {
      unreadable.push({ row: row.row, label, reason: 'INVALID_QUANTITY' });
      continue;
    }
    if (row.quantityMilli === null) {
      unreadable.push({ row: row.row, label, reason: 'MISSING_QUANTITY' });
      continue;
    }
    const match = index.match(identity);
    const holder = holderLevel ? holderOf(row, mapping, catalog) : null;
    const key = `${groupTarget(match, identity)}|${holder === null ? '' : holder.key}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, {
        match,
        identity,
        holder,
        rows: [row.row],
        fileQuantityMilli: row.quantityMilli,
      });
    } else {
      group.rows.push(row.row);
      group.fileQuantityMilli += row.quantityMilli;
    }
  }

  const lines: ReconcileLine[] = [];
  const touchedCards = new Map<string, { card: MatchableCard; holders: Holder[] }>();
  const touch = (card: MatchableCard, holder: Holder | null): void => {
    const entry = touchedCards.get(card.id) ?? { card, holders: [] };
    if (holder !== null) entry.holders.push(holder);
    touchedCards.set(card.id, entry);
  };

  /** The line of a group that reached one card: archived, or compared with the registry. */
  const cardLine = (
    group: Group,
    match: Extract<CardMatch, { readonly kind: 'FOUND' | 'ARCHIVED' }>,
  ): ReconcileLine => {
    const { identity, holder } = group;
    const { card } = match;
    touch(card, holder);
    const common = {
      ...baseOf(group),
      nomenclatureNumber: card.nomenclatureNumber,
      inventoryNumber: card.inventoryNumber ?? '',
      name: card.name,
      unit: card.unit,
      nameDiffers:
        (identity.nomenclatureNumber !== '' || identity.inventoryNumber !== '') &&
        identity.name !== '' &&
        foldName(identity.name) !== foldName(card.name),
    };
    if (match.kind === 'ARCHIVED') {
      return {
        ...common,
        status: 'ARCHIVED',
        systemQuantityMilli: 0,
        differenceMilli: group.fileQuantityMilli,
      };
    }
    const balances = balancesOf.get(card.id) ?? [];
    const systemQuantityMilli =
      holder === null
        ? sum(balances)
        : holder.known
          ? sum(balances.filter((balance) => holderMatches(balance, holder)))
          : 0;
    const differenceMilli = group.fileQuantityMilli - systemQuantityMilli;
    const status: ReconcileStatus =
      holder !== null && !holder.known
        ? 'ONLY_IN_FILE'
        : differenceMilli === 0
          ? 'MATCH'
          : differenceMilli > 0
            ? 'FILE_MORE'
            : 'SYSTEM_MORE';
    return { ...common, status, systemQuantityMilli, differenceMilli };
  };

  for (const group of groups.values()) {
    const { match, identity } = group;
    const fromFile = {
      ...baseOf(group),
      nomenclatureNumber: identity.nomenclatureNumber,
      inventoryNumber: identity.inventoryNumber,
      name: identity.name,
      unit: identity.unit,
      systemQuantityMilli: 0,
      differenceMilli: group.fileQuantityMilli,
    };
    switch (match.kind) {
      case 'NOT_FOUND':
        lines.push({
          ...fromFile,
          status: 'ONLY_IN_FILE',
          similar: match.similar.map((similar) => similar.nomenclatureNumber),
        });
        break;
      case 'AMBIGUOUS':
        for (const candidate of match.candidates) touch(candidate, null);
        lines.push({
          ...fromFile,
          status: 'AMBIGUOUS',
          candidates: match.candidates.map((candidate) => candidate.nomenclatureNumber),
        });
        break;
      case 'IDENTITY_CONFLICT':
      case 'NUMBER_CELL_LOOKALIKE':
        for (const candidate of match.candidates) touch(candidate, null);
        lines.push({
          ...fromFile,
          status: match.kind,
          candidates: match.candidates.map((candidate) => candidate.nomenclatureNumber),
        });
        break;
      case 'ARCHIVED':
      case 'FOUND':
        lines.push(cardLine(group, match));
        break;
      default: {
        const unreachable: never = match;
        throw new Error(`Unhandled card match: ${JSON.stringify(unreachable)}`);
      }
    }
  }

  if (holderLevel) {
    const nameOf = (list: readonly { id: string; name: string }[], id: string | null): string =>
      list.find((reference) => reference.id === id)?.name ?? '';
    for (const { card, holders } of touchedCards.values()) {
      if (holders.length === 0) continue;
      for (const balance of balancesOf.get(card.id) ?? []) {
        if (balance.quantityMilli === 0) continue;
        if (holders.some((holder) => holder.known && holderMatches(balance, holder))) continue;
        lines.push({
          status: 'SYSTEM_MORE',
          nomenclatureNumber: card.nomenclatureNumber,
          inventoryNumber: card.inventoryNumber ?? '',
          name: card.name,
          unit: card.unit,
          holder: {
            location: nameOf(catalog.references.LOCATION, balance.locationId),
            person: nameOf(catalog.references.PERSON, balance.personId),
          },
          fileQuantityMilli: 0,
          systemQuantityMilli: balance.quantityMilli,
          differenceMilli: -balance.quantityMilli,
          rows: [],
          nameDiffers: false,
          similar: [],
          candidates: [],
        });
      }
    }
  }

  const totals = new Map<string, { file: number; system: number }>();
  for (const line of lines) {
    if (!countedStatuses[line.status]) continue;
    const unitTotals = totals.get(line.unit) ?? { file: 0, system: 0 };
    unitTotals.file += line.fileQuantityMilli;
    unitTotals.system += line.systemQuantityMilli;
    totals.set(line.unit, unitTotals);
  }

  const count = (status: ReconcileStatus): number =>
    lines.filter((line) => line.status === status).length;
  const duplicates = [...groups.values()]
    .filter((group) => group.rows.length > 1)
    .map((group) => ({
      label: labelOf(group.identity),
      rows: group.rows,
    }));
  const registryOnly: RegistryOnlyCard[] = catalog.cards
    .filter((card) => card.isActive && !touchedCards.has(card.id))
    .map((card) => ({
      nomenclatureNumber: card.nomenclatureNumber,
      name: card.name,
      unit: card.unit,
      quantityMilli: sum(balancesOf.get(card.id) ?? []),
    }))
    .filter((entry) => entry.quantityMilli > 0);

  return {
    lines,
    totals: [...totals].map(([unit, value]) => ({
      unit,
      fileQuantityMilli: value.file,
      systemQuantityMilli: value.system,
      differenceMilli: value.file - value.system,
    })),
    counts: {
      matched: count('MATCH'),
      fileMore: count('FILE_MORE'),
      systemMore: count('SYSTEM_MORE'),
      onlyInFile: count('ONLY_IN_FILE'),
      ambiguous: count('AMBIGUOUS'),
      archived: count('ARCHIVED'),
      conflicts: count('IDENTITY_CONFLICT'),
      numberCellLookalikes: count('NUMBER_CELL_LOOKALIKE'),
      duplicatedInFile: duplicates.length,
    },
    duplicates,
    registryOnly,
    unreadable,
  };
}
