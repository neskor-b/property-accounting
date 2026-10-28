import { PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useCreateOperationType } from '../../api/operation-type-api';
import { OperationTypeCreateModal } from '../OperationTypeCreateModal';

type OperationTypeQuickCreateProps = {
  /** The mechanism the caller needs; the user cannot change it in the dialog. */
  readonly primitive: OperationTypeDto['primitive'];
  readonly onCreated: (operationType: OperationTypeDto) => void;
};

/**
 * A «Створити тип» button with its dialog, for a screen that needs a type of one mechanism
 * and must not send the user away to settings. The dialog configures the basis list too.
 * `onCreated` runs after the type is saved; the caller only selects it.
 */
export function OperationTypeQuickCreate({ primitive, onCreated }: OperationTypeQuickCreateProps) {
  const creation = useCreateOperationType();
  const [session, setSession] = useState<number | null>(null);

  return (
    <>
      <Button icon={<PlusOutlined />} onClick={() => setSession((current) => (current ?? 0) + 1)}>
        Створити тип
      </Button>
      <OperationTypeCreateModal
        key={session}
        open={session !== null}
        fixedPrimitive={primitive}
        confirmLoading={creation.isPending}
        onSubmit={async (values) => {
          const created = await creation.mutateAsync(values);
          setSession(null);
          onCreated(created);
        }}
        onCancel={() => setSession(null)}
      />
    </>
  );
}
