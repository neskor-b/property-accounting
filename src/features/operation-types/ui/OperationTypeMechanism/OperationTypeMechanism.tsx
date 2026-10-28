import { LockOutlined } from '@ant-design/icons';
import { Form, Input, Tooltip } from 'antd';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { primitiveHint, primitiveWithGroup } from '../../../../renderer/lib/primitive-label';

type OperationTypeMechanismProps = {
  readonly primitive: MovementPrimitive;
};

/** The read-only «Механізм» section of the operation type card: the mechanism and why it is fixed. */
export function OperationTypeMechanism({ primitive }: OperationTypeMechanismProps) {
  return (
    <Form layout="vertical" component="div">
      <Form.Item label="Механізм" style={{ marginBottom: 0 }}>
        <Tooltip title={`${primitiveHint(primitive)}. Механізм не змінюється після створення`}>
          <Input
            aria-label="Механізм"
            value={primitiveWithGroup(primitive)}
            disabled
            suffix={<LockOutlined aria-hidden="true" />}
          />
        </Tooltip>
      </Form.Item>
    </Form>
  );
}
