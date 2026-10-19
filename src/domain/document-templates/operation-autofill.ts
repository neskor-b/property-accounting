import type { MovementPrimitive } from '../operations/movement';
import { fillsFromOperationLine, type TemplateFieldKindSetting } from './field-kind';
import type { TemplateForm } from './template-form';
import type { TemplateRole } from './template-role';

/**
 * Resolves which template targets (roles, location and date fields, inventory, lists) an operation
 * can fill, and which of them need the user to choose. Pure: no I/O, no current date. A saved choice
 * applies only when it is among the options of its target; otherwise it is ignored.
 */

export type HolderSide = 'SOURCE' | 'DESTINATION';
export type DateSource = 'OPERATION_DATE' | 'DOCUMENT_DATE';

/** INCOMING [DESTINATION], TRANSFER [SOURCE, DESTINATION], OUTGOING [SOURCE], COMMISSION and DECOMMISSION [SOURCE]. */
export const holderSidesOf: Readonly<Record<MovementPrimitive, readonly HolderSide[]>> = {
  INCOMING: ['DESTINATION'],
  TRANSFER: ['SOURCE', 'DESTINATION'],
  OUTGOING: ['SOURCE'],
  COMMISSION: ['SOURCE'],
  DECOMMISSION: ['SOURCE'],
};

export type AutofillTargets = {
  readonly roleIds: readonly string[];
  readonly locationFields: readonly string[];
  readonly dateFields: readonly string[];
  readonly hasInventoryFields: boolean;
  readonly lists: readonly string[];
};

/**
 * Lists the blocks of a template form that an operation can fill. `roleIds` follow the order of
 * the `roles` the caller passes; fields and lists follow form order.
 */
export function autofillTargetsOf(input: {
  form: TemplateForm;
  fieldKinds: readonly TemplateFieldKindSetting[];
  roles: readonly TemplateRole[];
}): AutofillTargets {
  const outsideLists = input.fieldKinds.filter((setting) => setting.list === null);
  const namesOfKind = (kind: TemplateFieldKindSetting['kind']): string[] =>
    input.form.fields.filter((name) =>
      outsideLists.some((setting) => setting.name === name && setting.kind === kind),
    );
  return {
    roleIds: input.roles.filter((role) => role.list === null).map((role) => role.id),
    locationFields: namesOfKind('LOCATION'),
    dateFields: namesOfKind('DATE'),
    hasInventoryFields: outsideLists.some(
      (setting) => input.form.fields.includes(setting.name) && fillsFromOperationLine(setting.kind),
    ),
    lists: input.form.lists
      .filter((list) =>
        input.fieldKinds.some(
          (setting) =>
            setting.list === list.name &&
            list.columns.includes(setting.name) &&
            fillsFromOperationLine(setting.kind),
        ),
      )
      .map((list) => list.name),
  };
}

export type AutofillHolder = { readonly locationId: string; readonly personId: string | null };
export type AutofillOperation = {
  readonly primitive: MovementPrimitive;
  readonly source: AutofillHolder | null;
  readonly destination: AutofillHolder | null;
  readonly lineIds: readonly string[];
  readonly hasDocumentDate: boolean;
};
export type SavedAutofillChoices = {
  readonly roleSides: ReadonlyMap<string, HolderSide>;
  readonly fieldSources: ReadonlyMap<string, HolderSide | DateSource>;
};
export type AutofillStatus = 'FILLED' | 'CHOOSE' | 'MISSING';
type ResolvedTarget<Option> = {
  readonly status: AutofillStatus;
  readonly options: readonly Option[];
  readonly chosen: Option | null;
  readonly fromSavedChoice: boolean;
};
export type AutofillCoverage = {
  readonly filled: number;
  readonly choose: number;
  readonly total: number;
};
export type OperationAutofill = {
  readonly roles: readonly ({ readonly roleId: string } & ResolvedTarget<HolderSide>)[];
  readonly locationFields: readonly ({ readonly name: string } & ResolvedTarget<HolderSide>)[];
  readonly dateFields: readonly ({ readonly name: string } & ResolvedTarget<DateSource>)[];
  /** Options are line ids; `null` when the template has no inventory fields outside lists. */
  readonly inventory: ResolvedTarget<string> | null;
  readonly lists: readonly { readonly list: string; readonly status: 'FILLED' | 'MISSING' }[];
  readonly coverage: AutofillCoverage;
};

function resolveTarget<Option>(
  options: readonly Option[],
  saved: Option | undefined,
): ResolvedTarget<Option> {
  if (saved !== undefined && options.includes(saved)) {
    return { status: 'FILLED', options, chosen: saved, fromSavedChoice: true };
  }
  if (options.length === 1) {
    return { status: 'FILLED', options, chosen: options[0], fromSavedChoice: false };
  }
  return {
    status: options.length === 0 ? 'MISSING' : 'CHOOSE',
    options,
    chosen: null,
    fromSavedChoice: false,
  };
}

function savedSide(
  saved: HolderSide | DateSource | undefined,
  sides: readonly HolderSide[],
): HolderSide | undefined {
  return sides.find((side) => side === saved);
}

/**
 * Resolves every target against one operation and the saved choices; pure. `roles` in the result
 * follow the order of `targets.roleIds`; the other targets keep the order of `targets`.
 */
export function resolveOperationAutofill(input: {
  targets: AutofillTargets;
  operation: AutofillOperation;
  saved: SavedAutofillChoices;
}): OperationAutofill {
  const { targets, operation, saved } = input;
  const holders: Record<HolderSide, AutofillHolder | null> = {
    SOURCE: operation.source,
    DESTINATION: operation.destination,
  };
  const mechanismSides = holderSidesOf[operation.primitive];
  const locationSides = mechanismSides.filter((side) => holders[side] !== null);
  const personSides = locationSides.filter((side) => holders[side]?.personId != null);
  const dateOptions: readonly DateSource[] =
    operation.hasDocumentDate && targets.dateFields.length > 1
      ? ['OPERATION_DATE', 'DOCUMENT_DATE']
      : ['OPERATION_DATE'];

  const roles = targets.roleIds.map((roleId) => ({
    roleId,
    ...resolveTarget(personSides, saved.roleSides.get(roleId)),
  }));
  const locationFields = targets.locationFields.map((name) => ({
    name,
    ...resolveTarget(locationSides, savedSide(saved.fieldSources.get(name), locationSides)),
  }));
  const dateFields = targets.dateFields.map((name) => {
    const source = saved.fieldSources.get(name);
    return {
      name,
      ...resolveTarget(
        dateOptions,
        dateOptions.find((option) => option === source),
      ),
    };
  });
  const inventory = targets.hasInventoryFields ? resolveTarget(operation.lineIds, undefined) : null;
  const lists = targets.lists.map((list) => ({
    list,
    status: operation.lineIds.length > 0 ? ('FILLED' as const) : ('MISSING' as const),
  }));

  const statuses: AutofillStatus[] = [
    ...roles,
    ...locationFields,
    ...dateFields,
    ...(inventory === null ? [] : [inventory]),
    ...lists,
  ].map((target) => target.status);
  return {
    roles,
    locationFields,
    dateFields,
    inventory,
    lists,
    coverage: {
      filled: statuses.filter((status) => status === 'FILLED').length,
      choose: statuses.filter((status) => status === 'CHOOSE').length,
      total: statuses.length,
    },
  };
}

/** Preferred operation first, then most targets filled or choosable, then newest by date and creation. */
export function rankAutofillOperations<
  T extends {
    readonly id: string;
    readonly operationDate: string;
    readonly createdAt: string;
    readonly coverage: AutofillCoverage;
  },
>(operations: readonly T[], preferredId: string | null): readonly T[] {
  const reachable = (operation: T): number => operation.coverage.filled + operation.coverage.choose;
  return [...operations].sort((a, b) => {
    if (preferredId !== null && (a.id === preferredId) !== (b.id === preferredId)) {
      return a.id === preferredId ? -1 : 1;
    }
    if (reachable(a) !== reachable(b)) return reachable(b) - reachable(a);
    if (a.operationDate !== b.operationDate) return a.operationDate < b.operationDate ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return 0;
  });
}

export type GenerationSource = {
  readonly operationId: string;
  readonly roleSides: readonly { readonly roleId: string; readonly side: HolderSide }[];
  readonly fieldSources: readonly {
    readonly field: string;
    readonly source: HolderSide | DateSource;
  }[];
};

/** Whether every role and field of a generation source is a target of the template and its source fits the field kind. */
export function checkGenerationSource(input: {
  targets: AutofillTargets;
  source: GenerationSource;
}): boolean {
  const { targets, source } = input;
  return (
    source.roleSides.every(({ roleId }) => targets.roleIds.includes(roleId)) &&
    source.fieldSources.every(({ field, source: value }) => {
      if (targets.locationFields.includes(field))
        return value === 'SOURCE' || value === 'DESTINATION';
      if (targets.dateFields.includes(field))
        return value === 'OPERATION_DATE' || value === 'DOCUMENT_DATE';
      return false;
    })
  );
}
