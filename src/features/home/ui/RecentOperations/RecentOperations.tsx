import { Empty, Flex, Table, Tag, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { HomeRecentOperationDto } from '../../../../shared/home/contract';
import { formatDate } from '../../../../renderer/lib/format-date';
/** Creation-ordered recent work, including drafts; editing an old entry does not make it new. */
export function RecentOperations({
  operations,
}: {
  readonly operations: readonly HomeRecentOperationDto[];
}) {
  return (
    <Flex vertical gap="small">
      <Typography.Text type="secondary">
        За часом внесення; дата в рядку — дата операції
      </Typography.Text>
      <Table<HomeRecentOperationDto>
        size="small"
        pagination={false}
        rowKey="operationId"
        dataSource={[...operations]}
        locale={{
          emptyText: <Empty description="Операцій ще немає" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
        }}
        columns={[
          {
            title: 'Операція',
            render: (_, operation) => (
              <Link to="/operations/$operationId" params={{ operationId: operation.operationId }}>
                {operation.operationTypeName}
              </Link>
            ),
          },
          { title: 'Дата', render: (_, operation) => formatDate(operation.operationDate) },
          {
            title: 'Документ-підстава',
            render: (_, operation) =>
              operation.basisDocuments[0] ? (
                <Link
                  to="/documents/$documentId"
                  params={{ documentId: operation.basisDocuments[0].documentId }}
                >
                  {operation.basisDocuments[0].documentTypeName} ·{' '}
                  {operation.basisDocuments[0].number ?? 'Без номера'}
                </Link>
              ) : (
                'Без документа'
              ),
          },
          {
            title: 'Стан',
            render: (_, operation) => (
              <Tag>{operation.state === 'DRAFT' ? 'Чернетка' : 'Проведено'}</Tag>
            ),
          },
        ]}
      />
      <Link to="/operations" search={{}}>
        Усі операції
      </Link>
    </Flex>
  );
}
