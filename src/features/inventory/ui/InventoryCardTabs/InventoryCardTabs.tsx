import { Card, Tabs } from 'antd';
import type { InventoryCardDto } from '../../../../shared/contracts';
import { toInventoryCardTab, type InventoryCardTab } from '../../model/inventory-card-search-params';
import type { ServiceTermAction } from '../../model/inventory-form-request';
import type { InventoryFormValues } from '../../model/inventory-form-schema';
import { InventoryForm } from '../InventoryForm';
import styles from './InventoryCardTabs.module.css';
import { InventoryAllocationTab } from './InventoryAllocationTab';
import { InventoryDocumentsTab } from './InventoryDocumentsTab';
import { InventoryOperationHistoryTab } from './InventoryOperationHistoryTab';

type InventoryCardTabsProps = {
  readonly inventory: InventoryCardDto;
  readonly tab: InventoryCardTab;
  readonly onTabChange: (tab: InventoryCardTab) => void;
  readonly saveInventoryDetails: (values: InventoryFormValues, termAction: ServiceTermAction) => Promise<void>;
  readonly isSaving: boolean;
};

export function InventoryCardTabs({
  inventory,
  tab,
  onTabChange,
  saveInventoryDetails,
  isSaving,
}: InventoryCardTabsProps) {
  function tabLabel(label: string, count: number) {
    return (
      <span>
        {label} <span className={styles.tabCount}>{count}</span>
      </span>
    );
  }

  return (
    <Tabs
      className={styles.tabs}
      activeKey={tab}
      onChange={(nextTab) => onTabChange(toInventoryCardTab(nextTab))}
      items={[
        {
          key: 'holders' satisfies InventoryCardTab,
          label: tabLabel('Розподіл', inventory.holderDistribution.length),
          children: <InventoryAllocationTab inventory={inventory} />,
        },
        {
          key: 'history' satisfies InventoryCardTab,
          label: tabLabel('Історія операцій', inventory.operationHistory.length),
          children: (
            <InventoryOperationHistoryTab
              operations={inventory.operationHistory}
              unit={inventory.unit}
            />
          ),
        },
        {
          key: 'documents' satisfies InventoryCardTab,
          label: tabLabel('Документи', inventory.documents.length),
          children: (
            <InventoryDocumentsTab
              inventoryItemId={inventory.id}
              documents={inventory.documents}
              operations={inventory.operationHistory}
              unit={inventory.unit}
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
                isSaving={isSaving}
              />
            </Card>
          ),
        },
      ]}
    />
  );
}
