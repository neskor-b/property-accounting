import { Card, Empty, Tabs, Timeline } from 'antd';
import type { InventoryCardDto } from '../../../shared/contracts';
import { formatQuantity } from '../../../renderer/lib/format-quantity';
import { toInventoryCardTab, type InventoryCardTab } from '../model/inventory-card-search-params';
import type { InventoryFormValues } from '../model/inventory-form-schema';
import { InventoryForm } from './InventoryForm';

type SaveFailure = { readonly code: string; readonly message: string };

type InventoryCardTabsProps = {
  readonly inventory: InventoryCardDto;
  readonly tab: InventoryCardTab;
  readonly onTabChange: (tab: InventoryCardTab) => void;
  readonly saveInventoryDetails: (values: InventoryFormValues) => Promise<void>;
  readonly saveFailure: SaveFailure | null;
  readonly isSaving: boolean;
};

export function InventoryCardTabs({
  inventory,
  tab,
  onTabChange,
  saveInventoryDetails,
  saveFailure,
  isSaving,
}: InventoryCardTabsProps) {
  return (
    <Tabs
      className="inventory-card-tabs"
      activeKey={tab}
      onChange={(nextTab) => onTabChange(toInventoryCardTab(nextTab))}
      items={[
        {
          key: 'holders' satisfies InventoryCardTab,
          label: 'Розподіл',
          children:
            inventory.holderDistribution.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Розподіл відсутній" />
            ) : (
              <Timeline
                items={inventory.holderDistribution.map((holder) => ({
                  content: `${holder.locationName}${holder.personName ? ` — ${holder.personName}` : ''}: ${formatQuantity(holder.quantityMilli, inventory.unit)}`,
                }))}
              />
            ),
        },
        {
          key: 'history' satisfies InventoryCardTab,
          label: 'Історія операцій',
          children:
            inventory.operationHistory.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Історія операцій відсутня"
              />
            ) : (
              <Timeline
                items={inventory.operationHistory.map((operation) => ({
                  content: `${operation.operationDate}: ${operation.operationTypeName}${operation.editedAt ? ' (редаговано)' : ''} — ${formatQuantity(operation.quantityMilli, inventory.unit)}`,
                }))}
              />
            ),
        },
        {
          key: 'documents' satisfies InventoryCardTab,
          label: 'Документи',
          children:
            inventory.documents.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Документи відсутні" />
            ) : (
              <Timeline
                items={inventory.documents.map((document) => ({
                  content: `${document.documentTypeName} ${document.number} від ${document.documentDate}`,
                }))}
              />
            ),
        },
        {
          key: 'edit' satisfies InventoryCardTab,
          label: 'Редагувати реквізити',
          children: (
            <Card>
              <InventoryForm
                inventory={inventory}
                saveInventoryDetails={saveInventoryDetails}
                saveFailure={saveFailure}
                isSaving={isSaving}
              />
            </Card>
          ),
        },
      ]}
    />
  );
}
