import { Alert, Input, Modal, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { useInventorySearchQuery } from '../../api/inventory-api';

type Props = {
  readonly open: boolean;
  readonly onCancel: () => void;
  readonly onPick: (items: readonly InventorySummaryDto[]) => void;
};

const pageSize = 20;

const columns: ColumnsType<InventorySummaryDto> = [
  { title: 'Інвентарний номер', dataIndex: 'inventoryNumber', width: 180 },
  { title: 'Назва', dataIndex: 'name' },
  { title: 'Од. виміру', dataIndex: 'unit', width: 110 },
];

// Many active cards at once, with search; the choice survives paging and a new search.
export function InventoryItemsPicker({ open, onCancel, onPick }: Props) {
  return open ? <PickerModal onCancel={onCancel} onPick={onPick} /> : null;
}

function PickerModal({ onCancel, onPick }: Omit<Props, 'open'>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<ReadonlyMap<string, InventorySummaryDto>>(new Map());
  const search = useInventorySearchQuery({
    query,
    limit: pageSize,
    offset: (page - 1) * pageSize,
    state: 'ACTIVE',
  });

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
      okText={`Додати (${chosen.size})`}
      cancelText="Скасувати"
      okButtonProps={{ disabled: chosen.size === 0 }}
      onOk={() => onPick([...chosen.values()])}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Input.Search
        aria-label="Пошук майна"
        placeholder="Пошук за назвою або інвентарним номером"
        allowClear
        autoFocus
        onSearch={(value) => {
          setQuery(value.trim());
          setPage(1);
        }}
        style={{ marginBottom: 12 }}
      />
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
