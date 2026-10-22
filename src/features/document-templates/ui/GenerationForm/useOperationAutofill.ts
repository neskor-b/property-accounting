import { useEffect, useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { formatDate } from '../../../../renderer/lib/format-date';
import type {
  AutofillOperationDto,
  TemplateAutofillDto,
  TemplateFormDto,
} from '../../../../shared/document-templates/contract';
import {
  isBlankRow,
  type GenerationFormValues,
  type GenerationRow,
} from '../../model/generation-form-schema';
import {
  isManualPick,
  linePick,
  lineValue,
  operationCell,
  operationTargets,
  rowHasOperationValues,
  rowWithoutOperationValues,
  rowsOfOperation,
  slotCellsOf,
  withoutOperationValues,
  type AutofillTargetKey,
  type OperationTarget,
  type TemplateSettings,
} from '../../model/operation-autofill';
import { fieldKindAt, isInventoryKind } from '../../model/template-field-kinds';
import { fillSlotKeyOf, inventorySelectionOf } from '../../model/template-roles';
import type { GenerationInflection } from './useGenerationInflection';

/**
 * Where applying a source stands. `undecided` until the user (or the first default) picks an
 * operation or the manual mode, so a late or repeated read of the operations never applies one by
 * itself; `failed` names the fields whose operation text could not be inflected and are still
 * empty, so they must be checked. Generating waits only while `applying`.
 */
export type AutofillApplication =
  | { readonly status: 'undecided' }
  | { readonly status: 'idle' }
  | { readonly status: 'applying' }
  | { readonly status: 'failed'; readonly fieldsToCheck: readonly string[] };

// What the hook keeps: a failure by the indexes of the fields outside lists it left empty.
type ApplicationState =
  | Exclude<AutofillApplication, { readonly status: 'failed' }>
  | { readonly status: 'failed'; readonly fieldIndexes: readonly number[] };

type FieldsTarget = Exclude<OperationTarget, { readonly kind: 'LIST' }>;
type TargetOutcome = { readonly key: AutofillTargetKey; readonly fieldIndexes: readonly number[] };
type TargetJob = { readonly target: FieldsTarget; readonly option: string };

const settledTarget = (key: AutofillTargetKey): TargetOutcome => ({ key, fieldIndexes: [] });

/**
 * Fills the generation form from one operation of its document (specification §8.8 «Заповнення з
 * операції»). Must run under the form's `FormProvider`, with the form's single inflection.
 *
 * - `selectOperation` clears every value the previous source put there (rows of the operation with
 *   no hand edits go; edited rows stay as saved rows), records the operation and its resolved
 *   choices, and fills every resolved target;
 * - `choose` records the option of one target and fills only it;
 * - `fillManually` clears the operation's values and leaves the form without a source.
 *
 * A value typed or picked by hand is never overwritten, and a late inflection never lands after a
 * newer choice, the manual mode, an edit of its cell, or unmount. Texts stay in the form: progress
 * of a target is derived from the resolver and the current values (`targetFill`), never stored here.
 */
export function useOperationAutofill(input: {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly autofill: TemplateAutofillDto | undefined;
  readonly inflection: Pick<
    GenerationInflection,
    'fillRole' | 'writeCell' | 'writeRows' | 'cancelPending'
  >;
}) {
  const { form, settings, autofill, inflection } = input;
  const { fieldKinds, fieldRoles } = settings;
  const { control, getValues, setValue } = useFormContext<GenerationFormValues>();
  const operationId = useWatch({ control, name: 'autofill.operationId' });
  // Re-renders only when a field outside lists turns empty or filled, for `fieldsToCheck`.
  const emptyFields = useWatch({
    control,
    name: 'fields',
    compute: (fields) => fields.map((cell) => cell.value.trim() === ''),
  });
  // Hook-local: a remounted form starts `undecided` again. The caller's default applies only to a
  // form that is not dirty and has no operation, so a remount never applies a source twice.
  const [state, setState] = useState<ApplicationState>({ status: 'undecided' });
  const [savedChoicesRevealed, setSavedChoicesRevealed] = useState(false);
  // One applying session per source choice; a choice of one target joins the current session.
  // `id` only tells a superseded session apart; `mounted` says whether reporting is still wanted.
  const session = useRef({
    id: 0,
    pending: 0,
    failures: new Map<AutofillTargetKey, readonly number[]>(),
    mounted: false,
  });

  // An answer arriving after the form closed must not report into it. Setting the flag in setup
  // (not bumping `id` in cleanup) survives StrictMode's setup, cleanup, setup: the session started
  // by the first setup still settles out of `applying`.
  useEffect(() => {
    const current = session.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
    };
  }, []);

  const selected = autofill?.operations.find((operation) => operation.id === operationId) ?? null;
  const fieldSlotKeys = form.fields.map((name) =>
    fillSlotKeyOf({ fieldRoles, fieldKinds, list: null, name }),
  );

  function beginSession(): number {
    const current = session.current;
    current.id += 1;
    current.pending = 0;
    current.failures.clear();
    return current.id;
  }

  // Fills the targets and reports the session's outcome once nothing of it is pending. A fill
  // that throws counts as a failure of all its fields, so the state never stays `applying`.
  async function settle(
    id: number,
    jobs: readonly TargetJob[],
    operation: AutofillOperationDto,
  ): Promise<void> {
    const current = session.current;
    current.pending += 1;
    setState({ status: 'applying' });
    const results = await Promise.allSettled(
      jobs.map((job) => fillTarget(job.target, job.option, operation)),
    );
    if (current.id !== id || !current.mounted) return;
    current.pending -= 1;
    results.forEach((result, position) => {
      const { target } = jobs[position];
      const fieldIndexes =
        result.status === 'fulfilled'
          ? result.value.fieldIndexes
          : target.cells.map((cell) => cell.index);
      if (fieldIndexes.length === 0) current.failures.delete(target.key);
      else current.failures.set(target.key, fieldIndexes);
    });
    if (current.pending > 0) return;
    const fieldIndexes = [...new Set([...current.failures.values()].flat())];
    setState(fieldIndexes.length > 0 ? { status: 'failed', fieldIndexes } : { status: 'idle' });
  }

  // Clears the operation's values outside lists: all of them, or only those of one target.
  function clearFields(target?: FieldsTarget): void {
    const fields = getValues('fields');
    const rolePicks = getValues('rolePicks');
    const cleared = withoutOperationValues({ cells: fields, rolePicks, slotKeys: fieldSlotKeys });
    cleared.cells.forEach((cell, index) => {
      if (cell === fields[index]) return;
      if (target !== undefined && !target.cells.some((candidate) => candidate.index === index))
        return;
      inflection.writeCell(`fields.${index}`, cell);
    });
    for (const [key, pick] of Object.entries(cleared.rolePicks)) {
      if (pick === rolePicks[key]) continue;
      if (target !== undefined && !('slotKey' in target && target.slotKey === key)) continue;
      setValue(`rolePicks.${key}`, pick, { shouldDirty: true });
    }
  }

  // Clears the operation's rows and values in every list, then appends the rows of `operation`
  // to each list it fills.
  function rewriteLists(operation: AutofillOperationDto | null): void {
    form.lists.forEach((list, listIndex) => {
      const kinds = list.columns.map((column) =>
        fieldKindAt(fieldKinds, { list: list.name, name: column }),
      );
      const slotKeys = list.columns.map((column) =>
        fillSlotKeyOf({ fieldRoles, fieldKinds, list: list.name, name: column }),
      );
      inflection.cancelPending(listIndex);
      const rows = getValues(`lists.${listIndex}.rows`);
      const lines = operation?.lists.some(
        (target) => target.list === list.name && target.status === 'FILLED',
      )
        ? operation.lines
        : [];
      if (lines.length === 0 && !rows.some(rowHasOperationValues)) return;
      const kept = rows.flatMap((row) => rowWithoutOperationValues(row, slotKeys) ?? []);
      let end = kept.length;
      while (lines.length > 0 && end > 0 && isBlankRow(kept[end - 1])) end -= 1;
      const added: readonly GenerationRow[] = rowsOfOperation({
        kinds,
        lines,
        holders: operation?.holders ?? [],
        slotKeys,
        inventorySelection: inventorySelectionOf({
          ...settings,
          list: list.name,
          fields: list.columns,
        }),
      });
      inflection.writeRows(listIndex, [...kept.slice(0, end), ...added]);
    });
  }

  function failedIndexes(paths: readonly string[], target: FieldsTarget): readonly number[] {
    return target.cells.filter((cell) => paths.includes(cell.path)).map((cell) => cell.index);
  }

  // Fills the free cells of one target with its option. A target whose pick was made by hand is
  // left alone, and so is every cell that holds a text.
  async function fillTarget(
    target: FieldsTarget,
    option: string,
    operation: AutofillOperationDto,
  ): Promise<TargetOutcome> {
    const cellAt = (cell: { readonly path: `fields.${number}` }) => getValues(cell.path);
    if (
      'slotKey' in target &&
      isManualPick(getValues(`rolePicks.${target.slotKey}`), slotCellsOf(target).map(cellAt))
    )
      return settledTarget(target.key);
    const free = target.cells.filter((cell) => cellAt(cell).value.trim() === '');
    if (free.length === 0) return settledTarget(target.key);
    const holder = operation.holders.find((candidate) => candidate.side === option);
    switch (target.kind) {
      case 'ROLE': {
        const person = holder?.person ?? null;
        if (person === null) return settledTarget(target.key);
        setValue(`rolePicks.${target.slotKey}`, person.id, { shouldDirty: true });
        const outcome = await inflection.fillRole({
          cells: free,
          subject: { kind: 'PERSON', person },
          origin: 'OPERATION',
        });
        return { key: target.key, fieldIndexes: failedIndexes(outcome.failed, target) };
      }
      case 'LOCATION': {
        if (holder !== undefined)
          free.forEach((cell) =>
            inflection.writeCell(cell.path, operationCell(holder.locationName)),
          );
        return settledTarget(target.key);
      }
      case 'DATE': {
        const date = option === 'DOCUMENT_DATE' ? autofill?.documentDate : operation.operationDate;
        if (date != null)
          free.forEach((cell) => inflection.writeCell(cell.path, operationCell(formatDate(date))));
        return settledTarget(target.key);
      }
      case 'INVENTORY': {
        const line = operation.lines.find((candidate) => candidate.lineId === option);
        if (line === undefined) return settledTarget(target.key);
        for (const cell of free) {
          const value = lineValue(line, cell.kind);
          if (value !== null) inflection.writeCell(cell.path, operationCell(value));
        }
        const selection = inventorySelectionOf({ ...settings, list: null, fields: form.fields });
        if (selection !== null && free.some((cell) => isInventoryKind(cell.kind)))
          setValue(
            `rolePicks.${target.slotKey}`,
            linePick({ selection, line, holders: operation.holders }),
            { shouldDirty: true },
          );
        return settledTarget(target.key);
      }
    }
  }

  async function selectOperation(nextId: string): Promise<void> {
    const operation = autofill?.operations.find((candidate) => candidate.id === nextId);
    if (operation === undefined) return;
    const id = beginSession();
    setSavedChoicesRevealed(false);
    const targets = operationTargets({ form, settings, operation });
    clearFields();
    rewriteLists(operation);
    const resolved = targets.flatMap((target) =>
      target.kind !== 'LIST' && target.resolution.status === 'FILLED' && target.resolution.chosen
        ? [{ target, option: target.resolution.chosen }]
        : [],
    );
    setValue('autofill.operationId', operation.id, { shouldDirty: true });
    setValue(
      'autofill.choices',
      Object.fromEntries(resolved.map(({ target, option }) => [target.key, option])),
      { shouldDirty: true },
    );
    await settle(id, resolved, operation);
  }

  async function choose(key: AutofillTargetKey, option: string): Promise<void> {
    if (selected === null) return;
    const target = operationTargets({ form, settings, operation: selected }).find(
      (candidate) => candidate.key === key,
    );
    if (target === undefined || target.kind === 'LIST') return;
    if (!target.resolution.options.some((candidate) => candidate === option)) return;
    setValue(
      'autofill.choices',
      { ...getValues('autofill.choices'), [key]: option },
      {
        shouldDirty: true,
      },
    );
    clearFields(target);
    await settle(session.current.id, [{ target, option }], selected);
  }

  // The caller has confirmed «Заповнити вручну?».
  function fillManually(): void {
    beginSession();
    setSavedChoicesRevealed(false);
    clearFields();
    rewriteLists(null);
    setValue('autofill.operationId', null, { shouldDirty: true });
    setValue('autofill.choices', {}, { shouldDirty: true });
    setState({ status: 'idle' });
  }

  // A failure names only the fields still empty; once they are all filled it is over.
  const fieldsToCheck =
    state.status === 'failed'
      ? state.fieldIndexes.filter((index) => emptyFields[index]).map((index) => form.fields[index])
      : [];
  const application: AutofillApplication =
    state.status !== 'failed'
      ? state
      : fieldsToCheck.length > 0
        ? { status: 'failed', fieldsToCheck }
        : { status: 'idle' };

  return {
    selected,
    application,
    selectOperation,
    fillManually,
    choose,
    savedChoicesRevealed,
    revealSavedChoices: () => setSavedChoicesRevealed(true),
  };
}

export type OperationAutofill = ReturnType<typeof useOperationAutofill>;
