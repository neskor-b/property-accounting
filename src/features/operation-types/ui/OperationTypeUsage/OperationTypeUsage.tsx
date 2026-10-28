import { Link } from '@tanstack/react-router';
import { Card, Flex, Statistic, Typography } from 'antd';
import { useReferenceUsage } from '../../../references';

type OperationTypeUsageProps = {
  readonly operationTypeId: string;
};

/**
 * The «Використання» card of the operation type card: how many operations of the type are posted
 * and drafted, with a way into the journal filtered by the type.
 */
export function OperationTypeUsage({ operationTypeId }: OperationTypeUsageProps) {
  const usage = useReferenceUsage('OPERATION_TYPE');
  const operations = usage.data?.get(operationTypeId)?.find((link) => link.code === 'OPERATION');
  const total = operations?.count ?? 0;
  const drafts = operations?.code === 'OPERATION' ? operations.draftCount : 0;

  return (
    <Card title="Використання">
      <Flex vertical gap={12}>
        {usage.isError ? (
          <Typography.Text type="secondary">Не вдалося перевірити використання</Typography.Text>
        ) : (
          <Flex gap={32}>
            <Statistic title="Проведено" value={total - drafts} loading={usage.isLoading} />
            <Statistic title="Чернетки" value={drafts} loading={usage.isLoading} />
          </Flex>
        )}
        <Link to="/operations" search={{ operationTypeId, page: 1 }}>
          Відкрити журнал операцій
        </Link>
      </Flex>
    </Card>
  );
}
