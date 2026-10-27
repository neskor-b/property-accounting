import { Alert, Button, Checkbox, Flex, Input, Modal, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { useInventorySearchQuery, useMatchingInventoryLoader } from '../../api/inventory-api';
import {
  clearedFilterValues,
  filtersAfterClearing,
  hasAppliedFilters,
  hasAppliedHolderFilter,
  inventoryFilterRequestFields,
  type InventoryFilterValues,
} from '../../model/inventory-list-filters';
import { InventoryFilterChips } from '../InventoryFilterChips/InventoryFilterChips';
import { InventoryFilterDrawer } from '../InventoryFilterDrawer/InventoryFilterDrawer';

/** What the user asked for alongside the chosen cards. */
export type InventoryItemsPick = {
  /** True only when the holder filter is applied and «Заповнити кількість» is checked:
   * each item's `holderQuantityMilli` is then the quantity to fill. */
  readonly fillsHolderQuantity: boolean;
};

type Props = {
  readonly open: boolean;
  readonly onCancel: () => void;
  readonly onPick: (items: readonly InventorySummaryDto[], pick: InventoryItemsPick) => void;
  /** Offers «Заповнити кількість» while a place or person filter is applied. */
  readonly offersHolderQuantity?: boolean;
};

const pageSize = 20;

// The modal never exceeds the window: the room left for the table body is the window height minus
// the modal's own chrome (margins, title, toolbar, table header, pagination, footer), plus one more
// row while applied-filter chips are on screen.
const tableBodyMaxHeight = 'calc(100vh - 380px)';
const tableBodyMaxHeightWithChips = 'calc(100vh - 425px)';

const columns: ColumnsType<InventorySummaryDto> = [
  { title: 'Номенклатурний номер', dataIndex: 'nomenclatureNumber', width: 180 },
  {
    title: 'Інвентарний номер',
    dataIndex: 'inventoryNumber',
    width: 160,
    render: (inventoryNumber: string | null) => inventoryNumber ?? '—',
  },
  { title: 'Назва', dataIndex: 'name' },
  { title: 'Од. виміру', dataIndex: 'unit', width: 110 },
];

// Many cards at once, with search and the same filters as the property list; the choice survives
// paging, a new search and changed filters. Filters are ephemeral here: they are not in the route.
// With `offersHolderQuantity` and a place or person filter applied, the footer offers a fill-quantity
// checkbox; `onPick` then reports `fillsHolderQuantity` so the caller may use each card's
// `holderQuantityMilli` (the holder under whose filter the card was chosen).
export function InventoryItemsPicker({ open, onCancel, onPick, offersHolderQuantity }: Props) {
  return open ? (
    <PickerModal onCancel={onCancel} onPick={onPick} offersHolderQuantity={offersHolderQuantity} />
  ) : null;
}

function PickerModal({ onCancel, onPick, offersHolderQuantity }: Omit<Props, 'open'>) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<InventoryFilterValues>(clearedFilterValues);
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<ReadonlyMap<string, InventorySummaryDto>>(new Map());
  const matching = { query, ...inventoryFilterRequestFields(filters) };
  const search = useInventorySearchQuery({
    ...matching,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const loadAllMatching = useMatchingInventoryLoader();
  const failureToast = useFailureToast();
  const [isChoosingAll, setChoosingAll] = useState(false);
  const chipsShown = hasAppliedFilters(filters);
  const [fillsQuantity, setFillsQuantity] = useState(false);
  const quantityOffered = offersHolderQuantity === true && hasAppliedHolderFilter(filters);

  function applyFilters(next: InventoryFilterValues): void {
    setFilters(next);
    setPage(1);
  }

  // Takes everything the current search and filters match, not just the visible page.
  async function chooseAll(): Promise<void> {
    setChoosingAll(true);
    try {
      const all = await loadAllMatching(matching);
      setChosen(new Map([...chosen, ...all.map((item) => [item.id, item] as const)]));
    } catch (error) {
      failureToast('Не вдалося завантажити майно')(error);
    } finally {
      setChoosingAll(false);
    }
  }

  function toggle(items: readonly InventorySummaryDto[], selected: boolean): void {
    const next = new Map(chosen);
    for (const item of items) {
      if (selected) next.set(item.id, item);
      else next.delete(item.id);
    }
    setChosen(next);
  }

  return (
    <Modal
      open
      title="Додати майно"
      width={760}
      centered
      okText={`Додати (${chosen.size})`}
      cancelText="Скасувати"
      okButtonProps={{ disabled: chosen.size === 0 }}
      onOk={() =>
        onPick([...chosen.values()], { fillsHolderQuantity: quantityOffered && fillsQuantity })
      }
      onCancel={onCancel}
      footer={(_, { OkBtn, CancelBtn }) => (
        <Flex justify="space-between" align="center">
          {quantityOffered ? (
            <Tooltip title="Підставити в рядки кількість майна у вибраного місця та особи">
              <Checkbox
                checked={fillsQuantity}
                onChange={(event) => setFillsQuantity(event.target.checked)}
              >
                Заповнити кількість
              </Checkbox>
            </Tooltip>
          ) : (
            <span />
          )}
          <Flex gap="small">
            <CancelBtn />
            <OkBtn />
          </Flex>
        </Flex>
      )}
      destroyOnHidden
    >
      <Flex gap="small" style={{ marginBottom: 12 }}>
        <Input.Search
          aria-label="Пошук майна"
          placeholder="Пошук за назвою або номенклатурним номером"
          allowClear
          autoFocus
          onSearch={(value) => {
            setQuery(value.trim());
            setPage(1);
          }}
        />
        <InventoryFilterDrawer
          filters={filters}
          onApply={applyFilters}
          selection={{ query, context: { kind: 'CURRENT' } }}
        />
        <Button
          loading={isChoosingAll}
          disabled={!search.data?.total}
          onClick={() => void chooseAll()}
        >
          Вибрати все майно ({search.data?.total ?? 0})
        </Button>
        <Button disabled={chosen.size === 0} onClick={() => setChosen(new Map())}>
          Зняти вибір
        </Button>
      </Flex>
      {chipsShown ? (
        <div style={{ marginBottom: 12 }}>
          <InventoryFilterChips
            filters={filters}
            clearFilter={(key) => applyFilters(filtersAfterClearing(filters, key))}
            clearFilters={() => applyFilters(clearedFilterValues)}
          />
        </div>
      ) : null}
      {search.isError ? (
        <Alert
          type="error"
          showIcon
          title="Не вдалося завантажити майно"
          style={{ marginBottom: 12 }}
        />
      ) : null}
      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={[...(search.data?.items ?? [])]}
        loading={search.isLoading}
        locale={{ emptyText: 'Майна не знайдено' }}
        rowSelection={{
          selectedRowKeys: [...chosen.keys()],
          onSelect: (item, selected) => toggle([item], selected),
          onSelectAll: (selected, _rows, changed) => toggle(changed, selected),
        }}
        sticky
        scroll={{ y: chipsShown ? tableBodyMaxHeightWithChips : tableBodyMaxHeight }}
        pagination={{
          current: page,
          pageSize,
          total: search.data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
      />
    </Modal>
  );
}
