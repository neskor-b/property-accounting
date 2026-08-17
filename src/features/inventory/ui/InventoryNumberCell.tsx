import { CopyOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useClipboardCopy } from '../../../renderer/lib/use-clipboard-copy';

type InventoryNumberCellProps = {
  readonly inventoryNumber: string;
};

export function InventoryNumberCell({ inventoryNumber }: InventoryNumberCellProps) {
  const copyInventoryNumber = useClipboardCopy();

  return (
    <Button
      type="link"
      icon={<CopyOutlined aria-hidden="true" />}
      aria-label={`Скопіювати інвентарний номер ${inventoryNumber}`}
      onClick={(event) => {
        event.stopPropagation();
        copyInventoryNumber(inventoryNumber);
      }}
    >
      {inventoryNumber}
    </Button>
  );
}
