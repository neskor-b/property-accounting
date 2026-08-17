import { getRouteApi } from '@tanstack/react-router';
import { Alert, Card, Descriptions, Empty, Spin, Tabs, Timeline, Typography } from 'antd';
import type { InventoryCreateRequest } from '../../../shared/schemas';
import {
  InventoryRendererError,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../api/inventory-api';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { formatQuantity } from '../lib/formatQuantity';
import { toInventoryCardTab, type InventoryCardTab } from '../model/inventory-card-search-params';
import type { InventoryFormValues } from '../model/inventory-form-schema';
import { InventoryForm } from '../ui/InventoryForm';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

function updateErrorMessage(error: Error | null): string | null {
  return error instanceof InventoryRendererError
    ? error.message
    : error
      ? 'Не вдалося зберегти зміни'
      : null;
}

export function InventoryCardPage() {
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);

  async function saveInventoryDetails(values: InventoryFormValues): Promise<void> {
    const request: InventoryCreateRequest = {
      inventoryNumber: values.inventoryNumber,
      name: values.name,
      unit: values.unit,
      unitPriceMinor: values.unitPrice,
      bookNumber: values.bookNumber,
      sheet: values.sheet,
    };
    await update.mutateAsync(request);
  }

  if (card.isLoading) {
    return <Spin description="Завантаження картки майна…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку майна" />;
  }
  if (!card.data) {
    return <Empty description="Картку майна не знайдено" />;
  }

  const inventory = card.data;
  return (
    <section aria-labelledby="inventory-card-title">
      <Typography.Title id="inventory-card-title" level={1}>
        {inventory.name}
      </Typography.Title>
      <Descriptions
        bordered
        column={2}
        items={[
          { key: 'number', label: 'Інвентарний номер', children: inventory.inventoryNumber },
          { key: 'unit', label: 'Одиниця виміру', children: inventory.unit },
          {
            key: 'quantity',
            label: 'Загальна кількість',
            children: formatQuantity(inventory.totalQuantityMilli, inventory.unit),
          },
          {
            key: 'value',
            label: 'Поточна вартість',
            children: formatInventoryHryvnia(inventory.totalValueMinor),
          },
          { key: 'book', label: 'Номер книги', children: inventory.bookNumber ?? '—' },
          { key: 'sheet', label: 'Аркуш', children: inventory.sheet ?? '—' },
        ]}
      />
      <Tabs
        className="inventory-card-tabs"
        activeKey={tab}
        onChange={(nextTab) =>
          navigate({ search: (current) => ({ ...current, tab: toInventoryCardTab(nextTab) }) })
        }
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
                  saveError={updateErrorMessage(update.error)}
                  isSaving={update.isPending}
                />
              </Card>
            ),
          },
        ]}
      />
    </section>
  );
}
