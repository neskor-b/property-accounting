import { Page } from '../../../../renderer/lib/components';
import { useInventoryCreation } from '../../model/useInventoryCreation';
import { InventoryCreateForm } from '../../ui/InventoryCreateForm';

export function InventoryCreatePage() {
  const creation = useInventoryCreation();
  return (
    <Page title="Створення майна" backTo="/inventory">
      <InventoryCreateForm
        createdInventory={creation.createdInventory}
        cardFailure={creation.cardFailure}
        postingFailure={creation.postingFailure}
        isSaving={creation.isSaving}
        saveCardOnly={creation.saveCardOnly}
        saveWithInitialBalance={creation.saveWithInitialBalance}
      />
    </Page>
  );
}
