import {
  useInventoryShareOptionSource,
  useInventorySharesQuery,
  useInventorySummariesQuery,
} from '../../api/inventory-api';
import { parseInventoryShareChoiceKey } from '../../model/inventory-share-choice';
import { inventoryShareEntry, retainedShareOption } from './share-options';

/**
 * The options of a field that picks one share of any active card holding something, with the
 * share in `selectedValue` (a key of `inventoryShareChoiceKey`, or `''`) named even when the search
 * does not list it.
 */
export function useInventoryShareSource(selectedValue: string) {
  const choice = parseInventoryShareChoiceKey(selectedValue);
  const cardIds = choice === null ? [] : [choice.inventoryItemId];
  const summaries = useInventorySummariesQuery(cardIds);
  const shares = useInventorySharesQuery(cardIds);
  return useInventoryShareOptionSource({
    selectedValue,
    retainedOption:
      choice === null
        ? null
        : retainedShareOption({
            choice,
            card: summaries.data?.find((card) => card.id === choice.inventoryItemId) ?? null,
            shares: shares.data ?? null,
          }),
    selectedError: summaries.error ?? shares.error,
    toEntry: inventoryShareEntry,
  });
}
