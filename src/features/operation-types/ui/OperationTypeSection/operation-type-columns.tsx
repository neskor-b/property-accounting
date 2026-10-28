import { Link } from '@tanstack/react-router';
import { Flex, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { primitiveWithGroup } from '../../../../renderer/lib/primitive-label';
import { BasisDocumentsCell } from '../BasisDocumentsCell';
import { OperationTypeActions } from './OperationTypeActions';
import { OperationTypePostedCount } from './OperationTypePostedCount';

/**
 * Columns of the read-only operation types table (§5.1.1). The name opens the type's card, where
 * everything about the type is edited; an inactive type is muted and tagged next to its name.
 * Cells with behaviour own their queries and mutations.
 */
export const operationTypeColumns: ColumnsType<OperationTypeDto> = [
  {
    title: 'Назва',
    align: 'left',
    width: '30%',
    render: (_, record) => (
      <Flex gap={8} align="center" wrap>
        <Link to="/operation-types/$operationTypeId" params={{ operationTypeId: record.id }}>
          {record.isActive ? (
            record.name
          ) : (
            <Typography.Text type="secondary">{record.name}</Typography.Text>
          )}
        </Link>
        {record.isActive ? null : <Tag aria-label="Неактивний тип">Неактивний</Tag>}
      </Flex>
    ),
  },
  {
    title: 'Механізм',
    align: 'left',
    width: '22%',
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
    title: 'Проведено',
    align: 'right',
    width: 110,
    render: (_, record) => <OperationTypePostedCount operationTypeId={record.id} />,
  },
  {
    title: 'Дії',
    align: 'center',
    width: 64,
    render: (_, record) => <OperationTypeActions operationType={record} />,
  },
];
