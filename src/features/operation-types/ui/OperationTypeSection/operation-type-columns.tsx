import { Link } from '@tanstack/react-router';
import { Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { primitiveWithGroup } from '../../../../renderer/lib/primitive-label';
import { BasisDocumentsCell } from '../BasisDocumentsCell';
import { OperationTypeActions } from './OperationTypeActions';

/**
 * Columns of the read-only operation types table (§5.1.1). The name opens the type's card, where
 * everything about the type is edited; cells with behaviour own their mutations.
 */
export const operationTypeColumns: ColumnsType<OperationTypeDto> = [
  {
    title: 'Назва',
    align: 'left',
    render: (_, record) => (
      <Link to="/operation-types/$operationTypeId" params={{ operationTypeId: record.id }}>
        {record.name}
      </Link>
    ),
  },
  {
    title: 'Механізм',
    align: 'left',
    render: (_, record) => primitiveWithGroup(record.primitive),
  },
  {
    title: 'Документи-підстави',
    align: 'left',
    render: (_, record) => (
      <BasisDocumentsCell
        basisDocuments={record.basisDocuments}
        groups={record.basisDocumentGroups}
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
    render: (_, record) => <OperationTypeActions operationType={record} />,
  },
];
