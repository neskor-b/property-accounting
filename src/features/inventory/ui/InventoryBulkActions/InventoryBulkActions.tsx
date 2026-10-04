import { DownOutlined } from '@ant-design/icons';
import { Button, Dropdown } from 'antd';

type InventoryBulkActionsProps = {
  readonly selectedCount: number;
  readonly onStartService: () => void;
};

/** Design §3.5: the actions menu over the cards ticked in the list; absent while nothing is ticked. */
export function InventoryBulkActions({ selectedCount, onStartService }: InventoryBulkActionsProps) {
  if (selectedCount === 0) {
    return null;
  }
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [{ key: 'start-service', label: 'Почати експлуатацію…' }],
        onClick: () => onStartService(),
      }}
    >
      <Button>
        Дії з вибраними ({selectedCount}) <DownOutlined aria-hidden="true" />
      </Button>
    </Dropdown>
  );
}
