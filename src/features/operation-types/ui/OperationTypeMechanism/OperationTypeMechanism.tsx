import { LockOutlined } from '@ant-design/icons';
import { Flex, Typography } from 'antd';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { primitiveHint, primitiveWithGroup } from '../../../../renderer/lib/primitive-label';

type OperationTypeMechanismProps = {
  readonly primitive: MovementPrimitive;
};

/** The read-only mechanism of the operation type card: what it does and that it is fixed. */
export function OperationTypeMechanism({ primitive }: OperationTypeMechanismProps) {
  return (
    <Flex vertical gap={2}>
      <Typography.Text type="secondary">Механізм</Typography.Text>
      <Flex align="center" gap={6}>
        <LockOutlined aria-hidden="true" />
        <Typography.Text strong>{primitiveWithGroup(primitive)}</Typography.Text>
      </Flex>
      <Typography.Text type="secondary">
        {primitiveHint(primitive)}. Не змінюється після створення.
      </Typography.Text>
    </Flex>
  );
}
