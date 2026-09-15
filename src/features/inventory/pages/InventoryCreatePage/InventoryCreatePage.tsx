import { Page } from '../../../../renderer/lib/components';
import { useInventoryCreation } from '../../model/useInventoryCreation';
import { InventoryCreateForm } from '../../ui/InventoryCreateForm';

export function InventoryCreatePage() {
  const creation = useInventoryCreation();
  return (
    <Page
      title="Створення майна"
      subtitle="Створення нової картки майна й початок облікового запису"
    >
      <InventoryCreateForm
        createdInventory={creation.createdInventory}
        cardError={creation.cardError}
        postingError={creation.postingError}
        isSaving={creation.isSaving}
        saveCardOnly={creation.saveCardOnly}
        saveWithInitialBalance={creation.saveWithInitialBalance}
      />
    </Page>
  );
}
