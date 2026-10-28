import { LockOutlined } from '@ant-design/icons';
import { Card, Flex, Typography } from 'antd';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { primitiveHint, primitiveWithGroup } from '../../../../renderer/lib/primitive-label';

type OperationTypeMechanismProps = {
  readonly primitive: MovementPrimitive;
};

/** The read-only «Механізм» section of the operation type card: the mechanism and why it is fixed. */
export function OperationTypeMechanism({ primitive }: OperationTypeMechanismProps) {
  return (
    <Card title="Механізм">
      <Flex vertical gap={8}>
        <div>
          <Typography.Text strong>{primitiveWithGroup(primitive)}</Typography.Text>
          <Typography.Text type="secondary" style={{ display: 'block' }}>
            {primitiveHint(primitive)}
          </Typography.Text>
        </div>
        <Typography.Text type="secondary">
          <LockOutlined aria-hidden="true" /> Механізм не змінюється після створення
        </Typography.Text>
      </Flex>
    </Card>
  );
}
