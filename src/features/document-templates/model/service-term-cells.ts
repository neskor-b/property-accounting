import type { TemplateFormDto } from '../../../shared/document-templates/contract';
import { parseInventoryShareChoiceKey } from '../../inventory';
import {
  fieldCellPath,
  hasManualText,
  listCellPath,
  type CellPath,
  type GenerationCell,
  type GenerationFormValues,
} from './generation-form-schema';
import type { TemplateSettings } from './operation-autofill';
import { fieldKindAt } from './template-field-kinds';

/** A «Експлуатація: термін» cell the form filled by itself, with the service start it counts from. */
export type ServiceTermCell = {
  readonly path: CellPath;
  readonly servedSince: string;
  /** What the cell held when it was read; a later edit makes the cell the user's. */
  readonly before: GenerationCell;
};

/**
 * The term cells whose text the form itself put there for a share in service, outside lists and in
 * list rows. A cell the user typed over, a saved value of a repeated document, and a cell of a
 * row whose share was not picked (a card alone) are not listed: their text is not ours to change.
 */
export function serviceTermCells(input: {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly values: GenerationFormValues;
}): readonly ServiceTermCell[] {
  const { form, settings, values } = input;
  const inScope = (
    columns: readonly string[],
    list: string | null,
    cells: readonly GenerationCell[],
    pick: string | undefined,
    pathOf: (index: number) => CellPath,
  ): readonly ServiceTermCell[] => {
    const servedSince = parseInventoryShareChoiceKey(pick ?? '')?.servedSince ?? null;
    if (servedSince === null) return [];
    return columns.flatMap((name, index) => {
      const cell = cells[index];
      const isTerm = fieldKindAt(settings.fieldKinds, { list, name }) === 'INVENTORY_SERVICE_TERM';
      return isTerm && cell.value.trim() !== '' && !hasManualText(cell)
        ? [{ path: pathOf(index), servedSince, before: cell }]
        : [];
    });
  };
  return [
    ...inScope(form.fields, null, values.fields, values.rolePicks.inventory, fieldCellPath),
    ...form.lists.flatMap((list, listIndex) =>
      values.lists[listIndex].rows.flatMap((row, rowIndex) =>
        inScope(list.columns, list.name, row.cells, row.rolePicks.inventory, (index) =>
          listCellPath(listIndex, rowIndex, index),
        ),
      ),
    ),
  ];
}
