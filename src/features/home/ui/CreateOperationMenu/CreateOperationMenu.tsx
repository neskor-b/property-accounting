import type { MenuProps } from 'antd';
import { Button, Dropdown } from 'antd';
import { DownOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from '@tanstack/react-router';
import type { HomeQuickActionDto } from '../../../../shared/home/contract';

import { movementPrimitiveSchema } from '../../../../shared/operations/movement';
import { primitiveLabel } from '../../../../renderer/lib/primitive-label';

type CreateOperationMenuProps = {
  readonly quickActions: readonly HomeQuickActionDto[];
};

function quickActionItems(actions: readonly HomeQuickActionDto[]): MenuProps['items'] {
  return movementPrimitiveSchema.options.flatMap((primitive) => {
    const primitiveActions = actions.filter((action) => action.primitive === primitive);
    if (primitiveActions.length === 0) return [];
    return [
      {
        type: 'group' as const,
        label: primitiveLabel(primitive),
        children: primitiveActions.map((action) => ({
          key: action.operationTypeId,
          label: action.name,
        })),
      },
    ];
  });
}

/**
 * "Create operation" dropdown grouped by movement primitive; choosing a type
 * opens the new-operation form for it. Disabled when no type is available.
 */
export function CreateOperationMenu({ quickActions }: CreateOperationMenuProps) {
  const navigate = useNavigate();

  return (
    <Dropdown
      menu={{
        items: quickActionItems(quickActions),
        onClick: ({ key }) =>
          void navigate({
            to: '/operations/new',
            search: { operationTypeId: key },
          }),
      }}
      trigger={['click']}
      disabled={quickActions.length === 0}
    >
      <Button type="primary" icon={<PlusOutlined />}>
        Створити операцію <DownOutlined />
      </Button>
    </Dropdown>
  );
}
