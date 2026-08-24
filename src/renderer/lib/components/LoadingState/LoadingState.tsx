import { Spin, Flex } from 'antd';

export type LoadingStateProps = {
  description?: string;
};
export function LoadingState({ description = 'Завантаження…' }: LoadingStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Spin description={description} />
    </Flex>
  );
}
