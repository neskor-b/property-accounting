import { Alert, Flex } from 'antd';

export type AlertStateProps = {
  description?: string;
};

export function AlertState({ description = 'Сталася помилка' }: AlertStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Alert type="error" showIcon title={description} />
    </Flex>
  );
}
