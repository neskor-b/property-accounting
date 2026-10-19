import { App as AntdApp } from 'antd';
import type { UseFormGetValues, UseFormSetValue } from 'react-hook-form';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { fillSlotKeyOf, type FillSlot } from '../../model/template-roles';
import type { TemplateFormDto } from '../../../../shared/document-templates/contract';
import type { TemplateSettings } from '../../model/operation-autofill';
import { fieldInflectionAt } from '../../model/template-field-kinds';
import {
  fieldCellPath,
  listCellPath,
  hasManualText,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import type {
  CellTarget,
  FillOutcome,
  FillRoleInput,
  FieldInflection,
  RoleSubject,
} from './useGenerationInflection';

type Form = {
  readonly getValues: UseFormGetValues<GenerationFormValues>;
  readonly setValue: UseFormSetValue<GenerationFormValues>;
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly applyCase: (cells: readonly CellTarget[]) => Promise<void>;
  readonly fillRole: (input: FillRoleInput) => Promise<FillOutcome>;
};

export type RolePicksPath =
  `rolePicks.${string}` | `lists.${number}.rows.${number}.rolePicks.${string}`;

const fieldLocative = { one: 'полі', few: 'полях', many: 'полях', other: 'полях' } as const;

/** Fills a role's cells or inflects a column using the current template and RHF addresses.
 * A manual pick asks before overwriting manual text; declining keeps the texts and pick intact.
 */
export function useRolePick({ getValues, setValue, fillRole, applyCase, form, settings }: Form) {
  const { modal } = AntdApp.useApp();

  function confirmOverwrite(input: {
    readonly slot: FillSlot;
    readonly manualCount: number;
  }): Promise<boolean> {
    return new Promise((resolve) => {
      modal.confirm({
        title: 'Перезаписати ручні правки?',
        content: `У ${formatUkrainianCount(input.manualCount, fieldLocative)} «${input.slot.name}» є ручні правки. Перезаписати?`,
        okText: 'Перезаписати',
        cancelText: 'Скасувати',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }

  async function pickRole(input: {
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
    readonly cells: readonly CellTarget[];
    readonly picksPath: RolePicksPath;
  }): Promise<void> {
    const manualCount = input.cells.filter((cell) => hasManualText(getValues(cell.path))).length;
    if (manualCount > 0 && !(await confirmOverwrite({ slot: input.slot, manualCount }))) return;
    setValue(input.picksPath, input.subjectId, { shouldDirty: true });
    await fillRole({ cells: input.cells, subject: input.subject, origin: 'MANUAL' });
  }

  type Pick = {
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
  };

  function cellsOfSlot(
    slotKey: string,
    row?: { listIndex: number; rowIndex: number },
  ): CellTarget[] {
    const list = row === undefined ? null : form.lists[row.listIndex];
    return (list?.columns ?? form.fields).flatMap((name, index) => {
      const address = { list: list?.name ?? null, name };
      if (fillSlotKeyOf({ ...settings, ...address }) !== slotKey) return [];
      return [
        {
          ...fieldInflectionAt(settings, address),
          path:
            row === undefined
              ? fieldCellPath(index)
              : listCellPath(row.listIndex, row.rowIndex, index),
        },
      ];
    });
  }

  return {
    pickFieldsSlot(input: Pick): Promise<void> {
      return pickRole({
        ...input,
        cells: cellsOfSlot(input.slot.key),
        picksPath: `rolePicks.${input.slot.key}`,
      });
    },
    pickRowSlot(listIndex: number, input: Pick & { readonly rowIndex: number }): Promise<void> {
      return pickRole({
        ...input,
        cells: cellsOfSlot(input.slot.key, { listIndex, rowIndex: input.rowIndex }),
        picksPath: `lists.${listIndex}.rows.${input.rowIndex}.rolePicks.${input.slot.key}`,
      });
    },
    applyColumnCase(
      listIndex: number,
      columnIndex: number,
      column: FieldInflection,
    ): Promise<void> {
      return applyCase(
        Array.from({ length: getValues(`lists.${listIndex}.rows`).length }, (_, rowIndex) => ({
          ...column,
          path: listCellPath(listIndex, rowIndex, columnIndex),
        })),
      );
    },
  };
}
