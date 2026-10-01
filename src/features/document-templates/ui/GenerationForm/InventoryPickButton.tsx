import { DatabaseOutlined } from '@ant-design/icons';
import { Button, Form, Modal } from 'antd';
import { useId, useState, type ReactNode } from 'react';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { InventoryItemSelect, useInventorySummariesQuery } from '../../../inventory';
type Props = {
  readonly label: string;
  readonly onPick: (item: InventorySummaryDto) => void;
  readonly children?: ReactNode;
};

export function InventoryPickButton({ label, onPick, children }: Props) {
  const selectId = useId();
  const [open, setOpen] = useState(false);
  const [inventoryItemId, setInventoryItemId] = useState('');
  const summaries = useInventorySummariesQuery(inventoryItemId === '' ? [] : [inventoryItemId]);
  const selectedItem = summaries.data?.find((item) => item.id === inventoryItemId) ?? null;

  function close(): void {
    setOpen(false);
    setInventoryItemId('');
  }

  function insert(): void {
    if (selectedItem === null) return;
    onPick(selectedItem);
    close();
  }

  return (
    <>
      <Button
        type={children ? 'default' : 'text'}
        size="small"
        icon={<DatabaseOutlined aria-hidden="true" />}
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {children}
      </Button>
      <Modal
        title="Вибрати майно"
        open={open}
        onCancel={close}
        onOk={insert}
        width={520}
        okText="Вставити"
        cancelText="Скасувати"
        okButtonProps={{ disabled: selectedItem === null }}
      >
        <Form layout="vertical">
          <Form.Item label="Майно" htmlFor={selectId} style={{ marginBottom: 0 }}>
            <InventoryItemSelect
              id={selectId}
              label="Майно"
              value={inventoryItemId}
              selectedItem={selectedItem}
              selectedItemError={inventoryItemId === '' ? null : summaries.error}
              onChange={setInventoryItemId}
              onBlur={() => undefined}
              disabled={false}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
