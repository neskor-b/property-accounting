import { getRouteApi } from '@tanstack/react-router';
import { DownOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Flex } from 'antd';
import type { MenuProps } from 'antd';
import {
  useInventoryArchiveMutation,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../../api/inventory-api';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { InventorySummary } from '../../ui/InventorySummary';
import { inventoryUpdateRequestFrom } from '../../model/inventory-form-request';
import { buildInventoryAllocationRows } from '../../model/buildInventoryAllocationRows';
import { initialExpandedKeys } from '../../model/buildAllocationTree';
import type { InventoryDetailsFormValues } from '../../model/inventory-form-schema';
import { InventoryCardTabs } from '../../ui/InventoryCardTabs';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

export function InventoryCardPage() {
  const { notification, modal } = AntdApp.useApp();
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab, holdersExpanded } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
  const archive = useInventoryArchiveMutation(inventoryId);

  async function saveInventoryDetails(values: InventoryDetailsFormValues): Promise<void> {
    await update.mutateAsync(inventoryUpdateRequestFrom(values));
  }

  // A rejected archive (e.g. a nonzero balance) stays on the card and is surfaced as a toast.
  async function archiveInventory(): Promise<void> {
    try {
      await archive.mutateAsync();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося архівувати картку'));
    }
  }

  const inventory = card.data;
  // Service is changed by operations on shares from the «Розподіл» tab (share spec §5.1).
  const actionItems: MenuProps['items'] = [
    ...(inventory?.isActive ? [{ key: 'archive', label: 'Архівувати', danger: true }] : []),
  ];

  function selectAction(key: string): void {
    if (key === 'archive') {
      modal.confirm({
        title: 'Архівувати картку майна?',
        content: 'Архівна картка не пропонується у формах створення операцій.',
        okText: 'Архівувати',
        okButtonProps: { danger: true },
        cancelText: 'Скасувати',
        onOk: archiveInventory,
      });
    }
  }

  return (
    <Page
      stickyHeader={false}
      backTo="/inventory"
      title={inventory ? inventory.name : 'Картка майна'}
      subtitle="Картка майна, історія руху, архівний стан і пов’язані операції"
      titleActions={
        inventory ? (
          <Dropdown
            trigger={['click']}
            menu={{
              items:
                actionItems.length > 0
                  ? actionItems
                  : [{ key: 'empty', label: 'Немає доступних дій', disabled: true }],
              onClick: ({ key }) => selectAction(key),
            }}
            disabled={archive.isPending}
          >
            <Button loading={archive.isPending}>
              Дії <DownOutlined aria-hidden="true" />
            </Button>
          </Dropdown>
        ) : undefined
      }
    >
      <QueryState
        query={card}
        loading="Завантаження картки майна…"
        failed="Не вдалося завантажити картку майна"
        missing="Картку майна не знайдено"
      >
        {(loaded) => (
          <Flex vertical gap="large">
            <InventorySummary inventory={loaded} />
            <InventoryCardTabs
              inventory={loaded}
              tab={tab}
              onTabChange={(nextTab) =>
                navigate({ search: (current) => ({ ...current, tab: nextTab }) })
              }
              allocationView={{
                expandedKeys: initialExpandedKeys(
                  buildInventoryAllocationRows(loaded.holderDistribution),
                  holdersExpanded,
                ),
                // Expanding a row refines this screen, not a step the history arrows should replay.
                onExpandedKeysChange: (keys) =>
                  navigate({
                    search: (current) => ({ ...current, holdersExpanded: [...keys] }),
                    replace: true,
                    resetScroll: false,
                  }),
              }}
              saveInventoryDetails={saveInventoryDetails}
              isSaving={update.isPending}
            />
          </Flex>
        )}
      </QueryState>
    </Page>
  );
}
