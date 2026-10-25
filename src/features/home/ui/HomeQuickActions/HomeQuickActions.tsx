import { Button, Space, Tooltip } from 'antd';
import { Link } from '@tanstack/react-router';
import type { HomeQuickActionDto } from '../../../../shared/home/contract';
import { AddInventoryMenu } from '../../../../renderer/lib/components';
import { CreateOperationMenu } from '../CreateOperationMenu';
/** Named entry points into existing creation flows; document creation starts with type selection. */
export function HomeQuickActions({ actions }: { readonly actions: readonly HomeQuickActionDto[] }) {
  return (
    <Space wrap>
      <AddInventoryMenu />
      <Link to="/documents/new">
        <Button>Створити документ</Button>
      </Link>
      <Tooltip
        title={
          actions.length === 0
            ? 'Спочатку створіть активний тип операції в налаштуваннях'
            : undefined
        }
      >
        <span>
          <CreateOperationMenu quickActions={actions} />
        </span>
      </Tooltip>
    </Space>
  );
}
