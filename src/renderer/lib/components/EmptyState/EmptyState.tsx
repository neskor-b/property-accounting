import { Empty, Flex } from 'antd';

type EmptyStateProps = {
  description?: string;
};
export function EmptyState({ description }: EmptyStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Empty description={description} />
    </Flex>
  );
}
