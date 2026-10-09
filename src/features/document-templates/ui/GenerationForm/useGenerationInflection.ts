import { App as AntdApp } from 'antd';
import type { UseFormGetValues, UseFormSetValue } from 'react-hook-form';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { InflectionRequestDto } from '../../../../shared/contracts';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import type { GrammaticalCase, TemplateFieldKind } from '../../../../shared/schemas';
import { useInflectMutation } from '../../api/document-template-api';
import type { GenerationFormValues, InflectionSource } from '../../model/generation-form-schema';
import {
  inflectionWarningMessage,
  inventoryValue,
  isInventoryKind,
  personFieldSetting,
  personNominative,
} from '../../model/template-field-kinds';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

export type CellPath = `fields.${number}` | `lists.${number}.rows.${number}.cells.${number}`;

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

type Form = {
  readonly getValues: UseFormGetValues<GenerationFormValues>;
  readonly setValue: UseFormSetValue<GenerationFormValues>;
};

type Change = {
  readonly cell: CellTarget;
  readonly base: string;
  readonly gender: InflectionSource['gender'];
  readonly as: InflectionRequestDto['as'];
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

// Puts texts into the form in the case of their fields. The user's own typing is never
// inflected: only a picked person or an explicit case choice rewrites a value.
export function useGenerationInflection({ getValues, setValue }: Form) {
  const { message, notification } = AntdApp.useApp();
  const inflect = useInflectMutation();

  function write(path: CellPath, value: string, source: InflectionSource | null): void {
    setValue(`${path}.value`, value, { shouldDirty: true });
    setValue(`${path}.source`, source, { shouldDirty: true });
  }

  // One request for every change; a nominative text and an empty one need none.
  async function inflectChanges(changes: readonly Change[]): Promise<void> {
    const pending = changes.filter(
      (change) => change.base.trim() !== '' && change.cell.grammaticalCase !== 'NOMINATIVE',
    );
    for (const change of changes) {
      if (change.base.trim() === '') write(change.cell.path, change.base, null);
      else if (change.cell.grammaticalCase === 'NOMINATIVE')
        write(change.cell.path, change.base, {
          base: change.base,
          result: change.base,
          gender: change.gender,
        });
    }
    if (pending.length === 0) return;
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
        const { text, warning } = inflected[position];
        write(change.cell.path, text, { base: change.base, result: text, gender: change.gender });
        const warningText = inflectionWarningMessage({ warning, text: change.base });
        if (warningText !== null) warnings.add(warningText);
      });
      warnings.forEach((warning) => void message.warning(warning));
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відмінити значення'));
    }
  }

  return {
    // Rewrites the text of every given cell from its nominative; `NOMINATIVE` restores it.
    applyCase(cells: readonly CellTarget[]): Promise<void> {
      return inflectChanges(
        cells.map((cell) => {
          const { text, gender } = nominativeOf(getValues(cell.path));
          return {
            cell,
            base: text,
            gender,
            as: cell.kind === 'RESPONSIBLE_PERSON' ? 'PERSON_NAME' : 'PHRASE',
          };
        }),
      );
    },
    // Fills every given cell of one role with what the subject gives it, each in the case of its field.
    fillRole(input: {
      readonly cells: readonly CellTarget[];
      readonly subject: RoleSubject;
    }): Promise<void> {
      const { subject } = input;
      if (subject.kind === 'INVENTORY') {
        for (const cell of input.cells) {
          if (!isInventoryKind(cell.kind)) continue;
          const value = inventoryValue(subject.item, cell.kind);
          write(cell.path, value, { base: value, result: value, gender: null });
        }
        return Promise.resolve();
      }
      return inflectChanges(
        input.cells.flatMap((cell) => {
          const setting = personFieldSetting(cell.kind, cell.attributeId);
          if (setting === null) return [];
          const nominative = personNominative(subject.person, setting);
          return [{ cell, base: nominative.text, gender: nominative.gender, as: nominative.as }];
        }),
      );
    },
    isInflecting: inflect.isPending,
  };
}
