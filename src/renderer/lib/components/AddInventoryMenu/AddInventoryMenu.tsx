import { DownOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from '@tanstack/react-router';
import { Button, Dropdown, type MenuProps } from 'antd';

const addInventoryItems: MenuProps['items'] = [
  {
    key: 'excel-import',
    label: 'Імпорт з Excel',
  },
  {
    key: 'inventory-card',
    label: 'Створити картку майна',
  },
];

/** Opens the two existing entry points for adding one card or importing many cards. */
export function AddInventoryMenu() {
  const navigate = useNavigate();

  return (
    <Dropdown
      autoFocus
      menu={{
        items: addInventoryItems,
        onClick: ({ key }) => {
          if (key === 'excel-import') {
            void navigate({ to: '/tools/excel-import' });
            return;
          }
          if (key === 'inventory-card') {
            void navigate({ to: '/inventory/new' });
          }
        },
      }}
      trigger={['click']}
    >
      <Button type="primary" icon={<PlusOutlined aria-hidden="true" />}>
        Додати майно <DownOutlined aria-hidden="true" />
      </Button>
    </Dropdown>
  );
}
