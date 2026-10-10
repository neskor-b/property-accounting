import { useFormContext, useWatch } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../shared/inventory/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import { useQueryFailureNotice } from '../../../renderer/lib/notifications';
import { formatInventoryItemLabel, useInventorySummariesQuery } from '../../inventory';
import { useAvailableBalancesQuery } from '../api/operation-api';
import { lineConsequences, previewSide, type PreviewSides } from './balance-preview';
import {
  hasDestinationFields,
  lineServiceDate,
  takesFromSource,
  UNSELECTED_SHARE,
} from './mechanism-sides';
import type { OperationFormInput } from './operation-form-schema';
import type { PostingConsequence } from './posting-consequences';

/**
 * The balances of both sides, not per-line consequences: a line computes its own with
 * `useLineConsequences`, so typing a quantity re-renders that line alone.
 */
export type BalancePreview = PreviewSides & {
  /** Summaries of the chosen items by id: label and unit for every line. */
  readonly summaries: ReadonlyMap<string, InventorySummaryDto>;
  readonly summariesError: Error | null;
};

// The preview is quick feedback, not a rule: an invalid or empty quantity counts as zero, and
// the schema shows the error next to the field.
function quantityMilliForPreview(quantity: string): number {
  const parsed = parseQuantityMilli(quantity);
  return parsed !== null && parsed > 0 ? parsed : 0;
}

/**
 * The balances behind the «було → стане» preview of the operation form under the current
 * `FormProvider`: one batched balances request per side and one summaries request for all lines,
 * never one per row. The source side also supplies the shares a line chooses from. Subscribes to
 * the holders and the lines' item ids only, never to a quantity. Shows a failure notification once
 * per side; otherwise has no side effects.
 */
export function useBalancePreview(primitive: MovementPrimitive | null): BalancePreview {
  const { control } = useFormContext<OperationFormInput>();
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const destinationPersonId = useWatch({ control, name: 'destinationPersonId' });
  // `compute` re-renders only when the ids change (React Hook Form compares them deeply), so a
  // keystroke in a quantity never reaches the preview.
  const inventoryItemIds = useWatch({
    control,
    name: 'lines',
    compute: (lines) => lines.map((line) => line.inventoryItemId).filter((id) => id !== ''),
  });

  const sourceRequest =
    takesFromSource(primitive) && sourceLocationId !== '' && inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: sourceLocationId,
          personId: sourcePersonId === '' ? null : sourcePersonId,
        }
      : null;
  const destinationRequest =
    hasDestinationFields(primitive) && destinationLocationId !== '' && inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: destinationLocationId,
          personId: destinationPersonId === '' ? null : destinationPersonId,
        }
      : null;
  const sourceBalances = useAvailableBalancesQuery(sourceRequest);
  const destinationBalances = useAvailableBalancesQuery(destinationRequest);
  const inventorySummaries = useInventorySummariesQuery(inventoryItemIds);

  useQueryFailureNotice(sourceBalances.error, {
    key: 'operation-source-balance-preview-error',
    message: 'Не вдалося розрахувати залишки сторони вибуття',
  });
  useQueryFailureNotice(destinationBalances.error, {
    key: 'operation-destination-balance-preview-error',
    message: 'Не вдалося розрахувати залишки сторони призначення',
  });

  const summaries = new Map(
    (inventorySummaries.data ?? []).map((summary) => [summary.id, summary]),
  );

  return {
    source: previewSide({
      enabled: sourceRequest !== null,
      data: sourceBalances.data,
      isError: sourceBalances.isError,
    }),
    destination: previewSide({
      enabled: destinationRequest !== null,
      data: destinationBalances.data,
      isError: destinationBalances.isError,
    }),
    summaries,
    summariesError: inventorySummaries.error,
  };
}

/**
 * The «було → стане» of the line at `index` under the current `FormProvider`, against the shared
 * balances of `preview`. Subscribes to that line alone, so its quantity re-renders only its owner.
 * A line without an item or with an unchosen share has no consequences yet.
 */
export function useLineConsequences(line: {
  readonly index: number;
  readonly primitive: MovementPrimitive | null;
  readonly preview: BalancePreview;
}): readonly PostingConsequence[] {
  const { index, primitive, preview } = line;
  const { control } = useFormContext<OperationFormInput>();
  // Exact paths: a prefix such as `lines.1` would also match `lines.10.quantity`.
  const operationDate = useWatch({ control, name: 'operationDate', exact: true });
  const [inventoryItemId, servedSince, quantity] = useWatch({
    control,
    name: [
      `lines.${index}.inventoryItemId`,
      `lines.${index}.servedSince`,
      `lines.${index}.quantity`,
    ],
    exact: true,
  });

  if (primitive === null || inventoryItemId === '' || servedSince === UNSELECTED_SHARE) {
    return [];
  }
  const summary = preview.summaries.get(inventoryItemId);
  return lineConsequences(
    preview,
    {
      lineIndex: index,
      operationDate,
      inventoryItemId,
      servedSince: lineServiceDate(primitive, servedSince),
      label: summary ? formatInventoryItemLabel(summary) : inventoryItemId,
      quantityMilli: quantityMilliForPreview(quantity),
    },
    primitive,
  );
}
