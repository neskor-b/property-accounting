import { Empty } from 'antd';
import type { InventoryCardDto } from '../../../../shared/inventory/contract';
import { buildInventoryAllocationRows } from '../../model/buildInventoryAllocationRows';
import { InventoryAllocationTable, type AllocationView } from './InventoryAllocationTable';

type InventoryAllocationTabProps = {
  readonly inventory: InventoryCardDto;
  readonly allocationView: AllocationView;
};

export function InventoryAllocationTab({ inventory, allocationView }: InventoryAllocationTabProps) {
  const locations = buildInventoryAllocationRows(inventory.holderDistribution);
  if (!locations.length)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Майна на залишку немає" />;
  return (
    <InventoryAllocationTable
      inventoryItemId={inventory.id}
      locations={locations}
      unit={inventory.unit}
      allocationView={allocationView}
    />
  );
}
