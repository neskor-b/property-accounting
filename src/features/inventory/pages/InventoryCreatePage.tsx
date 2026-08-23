import { Typography } from 'antd';
import { useInventoryCreation } from '../model/useInventoryCreation';
import { InventoryCreateForm } from '../ui/InventoryCreateForm';

export function InventoryCreatePage() {
  const creation = useInventoryCreation();
  return (
    <section aria-labelledby="inventory-create-title">
      <Typography.Title id="inventory-create-title" level={1}>
        Створення майна
      </Typography.Title>
      <InventoryCreateForm
        createdInventory={creation.createdInventory}
        cardFailure={creation.cardFailure}
        postingFailure={creation.postingFailure}
        isSaving={creation.isSaving}
        saveCardOnly={creation.saveCardOnly}
        saveWithInitialBalance={creation.saveWithInitialBalance}
      />
    </section>
  );
}
