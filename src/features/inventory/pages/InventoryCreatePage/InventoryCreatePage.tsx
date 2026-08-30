import { PageTitle } from '../../../../renderer/lib/components';
import { useInventoryCreation } from '../../model/useInventoryCreation';
import { InventoryCreateForm } from '../../ui/InventoryCreateForm';

export function InventoryCreatePage() {
  const creation = useInventoryCreation();
  return (
    <section aria-labelledby="inventory-create-title">
      <PageTitle id="inventory-create-title" fallbackTo="/inventory">
        Створення майна
      </PageTitle>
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
