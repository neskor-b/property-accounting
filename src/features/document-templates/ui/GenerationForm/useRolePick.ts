import { App as AntdApp } from 'antd';
import type { UseFormGetValues, UseFormSetValue } from 'react-hook-form';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type { FillSlot } from '../../model/template-roles';
import { hasManualText, type GenerationFormValues } from '../../model/generation-form-schema';
import type { CellTarget, RoleSubject } from './useGenerationInflection';

type Form = {
  readonly getValues: UseFormGetValues<GenerationFormValues>;
  readonly setValue: UseFormSetValue<GenerationFormValues>;
  readonly fillRole: (input: {
    readonly cells: readonly CellTarget[];
    readonly subject: RoleSubject;
  }) => Promise<void>;
};

export type RolePicksPath =
  `rolePicks.${string}` | `lists.${number}.rows.${number}.rolePicks.${string}`;

const fieldLocative = { one: 'полі', few: 'полях', many: 'полях', other: 'полях' } as const;

// Picking a person for a role, or an inventory card, fills all of the slot's cells. A cell the user typed in since the last
// fill is not overwritten silently; declining leaves both the texts and the previous pick as they were.
export function useRolePick({ getValues, setValue, fillRole }: Form) {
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

  return async function pickRole(input: {
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
    readonly cells: readonly CellTarget[];
    readonly picksPath: RolePicksPath;
  }): Promise<void> {
    const manualCount = input.cells.filter((cell) => hasManualText(getValues(cell.path))).length;
    if (manualCount > 0 && !(await confirmOverwrite({ slot: input.slot, manualCount }))) return;
    setValue(input.picksPath, input.subjectId, { shouldDirty: true });
    await fillRole({ cells: input.cells, subject: input.subject });
  };
}
