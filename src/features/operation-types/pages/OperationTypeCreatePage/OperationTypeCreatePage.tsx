import { useId } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Button, Card } from 'antd';
import { FormActions, Page } from '../../../../renderer/lib/components';
import { useCreateOperationType } from '../../api/operation-type-api';
import { OperationTypeCreateForm } from '../../ui/OperationTypeCreateForm';

/** The «Новий тип операції» screen (§5.1.1): after creation the new type's card opens. */
export function OperationTypeCreatePage() {
  const formId = useId();
  const navigate = useNavigate();
  const creation = useCreateOperationType();
  const toSettings = () => navigate({ to: '/settings', search: { tab: 'operation-types' } });

  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'operation-types' }}
      title="Новий тип операції"
      subtitle="Назва, механізм і документи-підстави"
    >
      <Card>
        <OperationTypeCreateForm
          formId={formId}
          onSubmit={async (values) => {
            const created = await creation.mutateAsync(values);
            await navigate({
              to: '/operation-types/$operationTypeId',
              params: { operationTypeId: created.id },
            });
          }}
        />
        <FormActions>
          <Button onClick={() => void toSettings()}>Скасувати</Button>
          <Button type="primary" htmlType="submit" form={formId} loading={creation.isPending}>
            Створити
          </Button>
        </FormActions>
      </Card>
    </Page>
  );
}
