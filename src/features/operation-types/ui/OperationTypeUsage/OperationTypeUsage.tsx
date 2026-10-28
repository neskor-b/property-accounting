import { Link } from '@tanstack/react-router';
import { Card, Flex, Typography } from 'antd';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { useReferenceUsage } from '../../../references';

const operationForms = { one: 'операцію', few: 'операції', many: 'операцій', other: 'операції' };
const draftForms = { one: 'чернетку', few: 'чернетки', many: 'чернеток', other: 'чернетки' };

type OperationTypeUsageProps = {
  readonly operationTypeId: string;
};

/**
 * The «Використання» section of the operation type card: how many operations of the type are posted
 * and drafted, with a way into the journal filtered by the type.
 */
export function OperationTypeUsage({ operationTypeId }: OperationTypeUsageProps) {
  const usage = useReferenceUsage('OPERATION_TYPE');
  const operations = usage.data?.get(operationTypeId)?.find((link) => link.code === 'OPERATION');
  const total = operations?.count ?? 0;
  const drafts = operations?.code === 'OPERATION' ? operations.draftCount : 0;

  return (
    <Card title="Використання">
      <Flex vertical gap={8}>
        {usage.isError ? (
          <Typography.Text type="secondary">Не вдалося перевірити використання</Typography.Text>
        ) : usage.data === undefined ? (
          <Typography.Text type="secondary">Перевіряємо використання…</Typography.Text>
        ) : (
          <Typography.Text>
            Проведено {formatUkrainianCount(total - drafts, operationForms)},{' '}
            {formatUkrainianCount(drafts, draftForms)}
          </Typography.Text>
        )}
        <Link to="/operations" search={{ operationTypeId, page: 1 }}>
          Відкрити журнал операцій
        </Link>
        <Typography.Text type="secondary">
          Зміни діють на наступні проведення; проведені операції не змінюються
        </Typography.Text>
      </Flex>
    </Card>
  );
}
