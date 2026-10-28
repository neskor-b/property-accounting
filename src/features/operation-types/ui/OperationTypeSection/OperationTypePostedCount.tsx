import { Typography } from 'antd';
import { useReferenceUsage } from '../../../references';

/**
 * The «Проведено» cell of the operation types table: how many posted operations use the type.
 * Shares the usage query with the row menu, so the whole table makes one request.
 */
export function OperationTypePostedCount({
  operationTypeId,
}: {
  readonly operationTypeId: string;
}) {
  const usage = useReferenceUsage('OPERATION_TYPE');
  if (usage.data === undefined) return <Typography.Text type="secondary">—</Typography.Text>;
  const operations = usage.data.get(operationTypeId)?.find((link) => link.code === 'OPERATION');
  const posted = operations?.code === 'OPERATION' ? operations.count - operations.draftCount : 0;
  return <>{new Intl.NumberFormat('uk-UA').format(posted)}</>;
}
