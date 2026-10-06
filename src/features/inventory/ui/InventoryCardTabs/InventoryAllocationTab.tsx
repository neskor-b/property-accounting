import { Empty } from 'antd';
import type { InventoryCardDto } from '../../../../shared/contracts';
import { buildInventoryAllocationRows } from '../../model/buildInventoryAllocationRows';
import { InventoryAllocationTable } from './InventoryAllocationTable';

type InventoryAllocationTabProps = { readonly inventory: InventoryCardDto };

export function InventoryAllocationTab({ inventory }: InventoryAllocationTabProps) {
  const locations = buildInventoryAllocationRows(inventory.holderDistribution);
  if (!locations.length)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Майна на залишку немає" />;
  return (
    <InventoryAllocationTable
      inventoryItemId={inventory.id}
      locations={locations}
      unit={inventory.unit}
    />
  );
}
