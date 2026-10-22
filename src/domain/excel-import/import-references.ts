/**
 * Resolves the names a file puts in its place, person, book, category and source columns. A name finds
 * the active record of the same folded name; an unknown one is planned for creation unless the
 * user decided otherwise. Creation is only planned here (`PENDING`): whether a name is really
 * created depends on which rows finally import, which `resolveImport` settles.
 */
import { foldName } from './import-cell';
import type { CatalogReference, ReferenceField } from './import-fields';
import type {
  NewReference,
  ReferenceAction,
  ReferenceDecision,
  ReferenceProblem,
} from './import-problems';

export type ResolvedReference =
  | { readonly kind: 'EXISTING'; readonly id: string }
  | { readonly kind: 'PENDING'; readonly key: string };

export type ReferenceOutcome =
  | { readonly kind: 'EMPTY' }
  | { readonly kind: 'TARGET'; readonly target: ResolvedReference }
  | { readonly kind: 'SKIP' }
  | { readonly kind: 'INACTIVE'; readonly name: string };

type Usage = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly folded: string;
  readonly rows: Set<number>;
  effective: ReferenceAction;
};

function keyOf(field: ReferenceField, foldedName: string): string {
  return `${field}:${foldedName}`;
}

export class ReferenceResolver {
  private readonly decisions: ReadonlyMap<string, ReferenceDecision>;
  private readonly usages = new Map<string, Usage>();
  private readonly applied = new Set<string>();

  public constructor(
    private readonly lists: Readonly<Record<ReferenceField, readonly CatalogReference[]>>,
    decisions: readonly ReferenceDecision[],
  ) {
    this.decisions = new Map(
      decisions.map((decision) => [keyOf(decision.field, foldName(decision.name)), decision]),
    );
  }

  public resolve(input: {
    readonly field: ReferenceField;
    readonly text: string;
    readonly row: number;
  }): ReferenceOutcome {
    const { field, text, row } = input;
    if (text === '') return { kind: 'EMPTY' };
    const folded = foldName(text);
    const list = this.lists[field];
    const sameName = list.filter((reference) => foldName(reference.name) === folded);
    const active = sameName.find((reference) => reference.isActive);
    if (active !== undefined) {
      return { kind: 'TARGET', target: { kind: 'EXISTING', id: active.id } };
    }
    if (sameName.length > 0) return { kind: 'INACTIVE', name: text };

    const key = keyOf(field, folded);
    const usage = this.usages.get(key) ?? {
      field,
      name: text,
      folded,
      rows: new Set<number>(),
      effective: { kind: 'CREATE' } as ReferenceAction,
    };
    usage.rows.add(row);
    this.usages.set(key, usage);

    const decision = this.decisions.get(key);
    const action = decision?.action;
    if (action?.kind === 'SKIP_ROWS') {
      this.applied.add(key);
      usage.effective = action;
      return { kind: 'SKIP' };
    }
    if (action?.kind === 'USE_EXISTING') {
      const chosen = list.find((reference) => reference.id === action.id && reference.isActive);
      if (chosen !== undefined) {
        this.applied.add(key);
        usage.effective = action;
        return { kind: 'TARGET', target: { kind: 'EXISTING', id: chosen.id } };
      }
    }
    if (action?.kind === 'CREATE') this.applied.add(key);
    usage.effective = { kind: 'CREATE' };
    return { kind: 'TARGET', target: { kind: 'PENDING', key } };
  }

  /** Every unknown name some row reached, whatever happened to that row afterwards. */
  public problems(): readonly ReferenceProblem[] {
    return [...this.usages.values()].map((usage) => ({
      field: usage.field,
      name: usage.name,
      foldedName: usage.folded,
      rowCount: usage.rows.size,
      effective: usage.effective,
    }));
  }

  /** Decisions about names that no row reached, or that point to a record that cannot be used. */
  public rejected(): readonly { readonly field: ReferenceField; readonly name: string }[] {
    return [...this.decisions.entries()]
      .filter(([key]) => !this.applied.has(key))
      .map(([, decision]) => ({ field: decision.field, name: decision.name }));
  }

  /** The record a pending key stands for, as the plan lists it. */
  public describe(key: string): NewReference {
    const usage = this.usages.get(key);
    if (usage === undefined) throw new Error(`Unknown pending reference ${key}`);
    return { field: usage.field, name: usage.name };
  }
}
