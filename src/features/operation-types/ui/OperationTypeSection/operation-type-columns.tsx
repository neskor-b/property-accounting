import { Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { primitiveLabel } from '../../../../renderer/lib/primitive-label';
import { AllowedDocumentTypesCell } from './AllowedDocumentTypesCell';
import { BasisRequiredSwitch } from './BasisRequiredSwitch';
import { OperationTypeActions } from './OperationTypeActions';

/**
 * Columns of the operation types table. A function of the section's handlers only:
 * cells with behaviour are components that own their own mutations.
 */
export function operationTypeColumns(handlers: {
  readonly onEditAllowed: (type: OperationTypeDto) => void;
  readonly onRename: (type: OperationTypeDto) => void;
}): ColumnsType<OperationTypeDto> {
  return [
    { title: 'Назва', dataIndex: 'name', align: 'left' },
    {
      title: 'Механізм',
      align: 'center',
      render: (_, record) => primitiveLabel(record.primitive),
    },
    {
      title: 'Підстава обовʼязкова',
      align: 'center',
      render: (_, record) => <BasisRequiredSwitch operationType={record} />,
    },
    {
      title: 'Допустимі підстави',
      align: 'center',
      width: 280,
      render: (_, record) => (
        <AllowedDocumentTypesCell
          operationType={record}
          onEdit={() => handlers.onEditAllowed(record)}
        />
      ),
    },
    {
      title: 'Стан',
      align: 'center',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний тип">Неактивний</Tag>,
    },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_, record) => (
        <OperationTypeActions operationType={record} onRename={() => handlers.onRename(record)} />
      ),
    },
  ];
}
