import { App as AntdApp } from 'antd';
import { useRef } from 'react';
import type { UseFormGetValues, UseFormSetValue } from 'react-hook-form';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type {
  GrammaticalCase,
  InflectionRequestDto,
  TemplateFieldKind,
} from '../../../../shared/document-templates/contract';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { useInflectMutation } from '../../api/document-template-api';
import type {
  CellPath,
  GenerationCell,
  GenerationFormValues,
  GenerationRow,
  InflectionSource,
} from '../../model/generation-form-schema';
import {
  inflectionWarningMessage,
  inventoryValue,
  isInventoryKind,
  personFieldSetting,
  personNominative,
} from '../../model/template-field-kinds';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

// One input of the form and what decides how its text is inflected.
export type CellTarget = {
  readonly path: CellPath;
  readonly kind: TemplateFieldKind;
  readonly attributeId: string | null;
  readonly grammaticalCase: GrammaticalCase;
};

// What a field says about itself; the form adds where the text lives.
export type FieldInflection = Omit<CellTarget, 'path'>;

// What a picked role gives its fields: a person gives names and attributes, an inventory card its own columns.
export type RoleSubject =
  | { readonly kind: 'PERSON'; readonly person: ResponsiblePersonDto }
  | { readonly kind: 'INVENTORY'; readonly item: InventorySummaryDto };

/** Who asked for a fill: the chosen operation marks its cells `fromOperation`, a picker does not. */
export type FillOrigin = 'OPERATION' | 'MANUAL';

/** The cells a fill could not inflect: they keep what they held, and the caller says which to check. */
export type FillOutcome = { readonly failed: readonly CellPath[] };

export type FillRoleInput = {
  readonly cells: readonly CellTarget[];
  readonly subject: RoleSubject;
  readonly origin: FillOrigin;
};

type Form = {
  readonly getValues: UseFormGetValues<GenerationFormValues>;
  readonly setValue: UseFormSetValue<GenerationFormValues>;
};

type Claim = {
  readonly ticket: number;
  readonly before: GenerationCell;
  readonly previousMark: boolean;
};

type Change = {
  readonly cell: CellTarget;
  readonly base: string;
  readonly gender: InflectionSource['gender'];
  readonly as: InflectionRequestDto['as'];
  readonly fromOperation: boolean;
};

// The nominative text of a cell: the remembered source while the text is still exactly what was
// inflected from it, otherwise whatever the user typed since (taken as the nominative).
function nominativeOf(value: {
  readonly value: string;
  readonly source: InflectionSource | null;
}): { text: string; gender: InflectionSource['gender'] } {
  return value.source && value.source.result === value.value
    ? { text: value.source.base, gender: value.source.gender }
    : { text: value.value, gender: null };
}

function sameCell(left: GenerationCell, right: GenerationCell): boolean {
  return (
    left.value === right.value &&
    left.fromOperation === right.fromOperation &&
    left.source?.base === right.source?.base &&
    left.source?.result === right.source?.result &&
    left.source?.gender === right.source?.gender
  );
}

const nominativeSource = (
  text: string,
  gender: InflectionSource['gender'],
): InflectionSource | null => (text.trim() === '' ? null : { base: text, result: text, gender });

/**
 * Puts texts into the form in the case of their fields, and is the one writer of every text the
 * form fills by itself. The user's own typing is never inflected: only a picked person, the chosen
 * operation or an explicit case choice rewrites a value.
 *
 * An inflected text arrives later than it was asked for. It is written only while its cell is still
 * claimed by that request and unchanged since: any later write through this hook, a list rewrite, or
 * the user's typing makes the late answer stale, and it is dropped. Create one per form.
 */
export function useGenerationInflection({ getValues, setValue }: Form) {
  const { message, notification } = AntdApp.useApp();
  const inflect = useInflectMutation();
  // The request that owns each cell's next text; per form, never shared between forms.
  const claims = useRef({ last: 0, byPath: new Map<CellPath, number>() });

  function put(path: CellPath, cell: GenerationCell): void {
    claims.current.byPath.delete(path);
    setValue(`${path}.value`, cell.value, { shouldDirty: true });
    setValue(`${path}.source`, cell.source, { shouldDirty: true });
    setValue(`${path}.fromOperation`, cell.fromOperation, { shouldDirty: true });
  }

  // Marks the cell's origin at once, so a change of source made while the text is inflected sees
  // where the cell is going, and remembers it as it is now to detect a later edit. `previousMark`
  // is restored when the request fails, so a failed fill never relabels the text the cell keeps.
  function claim(change: Change): Claim {
    const { path } = change.cell;
    const previousMark = getValues(`${path}.fromOperation`);
    setValue(`${path}.fromOperation`, change.fromOperation, { shouldDirty: true });
    claims.current.last += 1;
    claims.current.byPath.set(path, claims.current.last);
    return { ticket: claims.current.last, before: { ...getValues(path) }, previousMark };
  }

  function stillClaimed(path: CellPath, claimed: Claim) {
    return (
      claims.current.byPath.get(path) === claimed.ticket &&
      sameCell(getValues(path), claimed.before)
    );
  }

  // One request for every change; a nominative text and an empty one need none. A failure is a
  // toast unless the caller reports it itself (`failureReport: 'CALLER'`), so it is said once.
  async function inflectChanges(
    changes: readonly Change[],
    failureReport: 'TOAST' | 'CALLER',
  ): Promise<FillOutcome> {
    const pending = changes.filter(
      (change) => change.base.trim() !== '' && change.cell.grammaticalCase !== 'NOMINATIVE',
    );
    for (const change of changes) {
      if (pending.includes(change)) continue;
      put(change.cell.path, {
        value: change.base,
        source: nominativeSource(change.base, change.gender),
        fromOperation: change.fromOperation,
      });
    }
    if (pending.length === 0) return { failed: [] };
    const claimed = pending.map(claim);
    try {
      const inflected = await inflect.mutateAsync(
        pending.map((change): InflectionRequestDto => ({
          text: change.base,
          grammaticalCase: change.cell.grammaticalCase,
          as: change.as,
          gender: change.gender,
        })),
      );
      const warnings = new Set<string>();
      pending.forEach((change, position) => {
        if (!stillClaimed(change.cell.path, claimed[position])) return;
        const { text, warning } = inflected[position];
        put(change.cell.path, {
          value: text,
          source: { base: change.base, result: text, gender: change.gender },
          fromOperation: change.fromOperation,
        });
        const warningText = inflectionWarningMessage({ warning, text: change.base });
        if (warningText !== null) warnings.add(warningText);
      });
      warnings.forEach((warning) => void message.warning(warning));
      return { failed: [] };
    } catch (error) {
      if (failureReport === 'TOAST')
        notification.error(failureNotification(error, 'Не вдалося відмінити значення'));
      const failed = pending.flatMap((change, position) => {
        const { path } = change.cell;
        if (!stillClaimed(path, claimed[position])) return [];
        claims.current.byPath.delete(path);
        setValue(`${path}.fromOperation`, claimed[position].previousMark, { shouldDirty: true });
        return [path];
      });
      return { failed };
    }
  }

  return {
    // Rewrites the text of every given cell from its nominative; `NOMINATIVE` restores it. The
    // cell keeps its origin.
    async applyCase(cells: readonly CellTarget[]): Promise<void> {
      await inflectChanges(
        cells.map((cell) => {
          const current = getValues(cell.path);
          const { text, gender } = nominativeOf(current);
          return {
            cell,
            base: text,
            gender,
            as: cell.kind === 'RESPONSIBLE_PERSON' ? 'PERSON_NAME' : 'PHRASE',
            fromOperation: current.fromOperation,
          };
        }),
        'TOAST',
      );
    },
    // Fills every given cell of one role with what the subject gives it, each in the case of its
    // field. A failure of a manual pick is a toast; one of the operation is only in the outcome.
    fillRole(input: FillRoleInput): Promise<FillOutcome> {
      const { subject } = input;
      const fromOperation = input.origin === 'OPERATION';
      if (subject.kind === 'INVENTORY') {
        for (const cell of input.cells) {
          if (!isInventoryKind(cell.kind)) continue;
          const value = inventoryValue(subject.item, cell.kind);
          put(cell.path, {
            value,
            source: { base: value, result: value, gender: null },
            fromOperation,
          });
        }
        return Promise.resolve({ failed: [] });
      }
      return inflectChanges(
        input.cells.flatMap((cell) => {
          const setting = personFieldSetting(cell.kind, cell.attributeId);
          if (setting === null) return [];
          const nominative = personNominative(subject.person, setting);
          return [
            {
              cell,
              base: nominative.text,
              gender: nominative.gender,
              as: nominative.as,
              fromOperation,
            },
          ];
        }),
        // The operation's fill reports its failed cells through the autofill state instead.
        fromOperation ? 'CALLER' : 'TOAST',
      );
    },
    // Writes one cell as given, dropping any inflection still on its way to it.
    writeCell: put,
    // Replaces the rows of a list; inflections on their way to any of its cells are dropped, since
    // a row index may now name another row.
    writeRows(listIndex: number, rows: readonly GenerationRow[]): void {
      const prefix = `lists.${listIndex}.`;
      for (const path of claims.current.byPath.keys()) {
        if (path.startsWith(prefix)) claims.current.byPath.delete(path);
      }
      setValue(`lists.${listIndex}.rows`, [...rows], { shouldDirty: true });
    },
    isInflecting: inflect.isPending,
  };
}

export type GenerationInflection = ReturnType<typeof useGenerationInflection>;
