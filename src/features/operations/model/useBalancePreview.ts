import { useFormContext, useWatch } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import { useQueryFailureNotice } from '../../../renderer/lib/notifications';
import { formatInventoryItemLabel, useInventorySummariesQuery } from '../../inventory';
import { useAvailableBalancesQuery } from '../api/operation-api';
import { previewSide, type PreviewSide } from './balance-preview';
import {
  hasDestinationFields,
  lineLaunch,
  takesFromSource,
  UNSELECTED_SHARE,
} from './mechanism-sides';
import type { OperationFormInput } from './operation-form-schema';
import { postingConsequences, type PostingConsequence } from './posting-consequences';

export type BalancePreview = {
  readonly source: PreviewSide;
  readonly destination: PreviewSide;
  readonly consequences: readonly PostingConsequence[];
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
 * The «було → стане» preview of the operation form under the current `FormProvider`: one batched
 * balances request per side and one summaries request for all lines, never one per row. The source
 * side also supplies the shares a line chooses from. Shows a failure notification once per side;
 * otherwise has no side effects.
 */
export function useBalancePreview(primitive: MovementPrimitive | null): BalancePreview {
  const { control } = useFormContext<OperationFormInput>();
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const destinationPersonId = useWatch({ control, name: 'destinationPersonId' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');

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

  const consequences =
    primitive === null
      ? []
      : postingConsequences({
          primitive,
          lines: lines
            .map((line, lineIndex) => {
              const summary = summaries.get(line.inventoryItemId);
              return {
                lineIndex,
                inventoryItemId: line.inventoryItemId,
                launch: lineLaunch(primitive, line.serviceOperationId),
                label: summary ? formatInventoryItemLabel(summary) : line.inventoryItemId,
                quantityMilli: quantityMilliForPreview(line.quantity),
              };
            })
            .filter(
              (line) =>
                line.inventoryItemId !== '' &&
                lines[line.lineIndex].serviceOperationId !== UNSELECTED_SHARE,
            ),
          sourceBalances: sourceBalances.data ?? [],
          destinationBalances: destinationBalances.data ?? [],
        });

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
    consequences,
    summaries,
    summariesError: inventorySummaries.error,
  };
}
