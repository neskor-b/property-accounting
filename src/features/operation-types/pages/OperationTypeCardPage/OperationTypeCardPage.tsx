import { getRouteApi } from '@tanstack/react-router';
import { Button, Col, Flex, Row, Tag } from 'antd';
import { FormProvider } from 'react-hook-form';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { primitiveWithGroup } from '../../../../renderer/lib/primitive-label';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useOperationTypes } from '../../api/operation-type-api';
import { useOperationTypeBasisForm } from '../../model/useOperationTypeBasisForm';
import { OperationTypeBasisSection } from '../../ui/OperationTypeBasisDocumentsForm';
import { OperationTypeNameForm } from '../../ui/OperationTypeNameForm';
import { OperationTypeRecordActions } from '../../ui/OperationTypeRecordActions';
import { OperationTypeUsage } from '../../ui/OperationTypeUsage';

const operationTypeCardRoute = getRouteApi('/operation-types/$operationTypeId');

/** The operation type card (§5.1.1): basis list beside the type's name, mechanism and usage. */
export function OperationTypeCardPage() {
  const { operationTypeId } = operationTypeCardRoute.useParams();
  // The same cached list the settings table reads, as on the document type card.
  const catalog = useOperationTypes(true);
  const operationType = catalog.data?.find((type) => type.id === operationTypeId) ?? null;

  if (operationType !== null) {
    return <LoadedCard key={operationType.id} operationType={operationType} />;
  }
  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'operation-types' }}
      title="Тип операції"
      subtitle="Картка типу операції"
    >
      <QueryState
        query={{ data: null, isLoading: catalog.isLoading, isError: catalog.isError }}
        loading="Завантаження типу операції…"
        failed="Не вдалося завантажити типи операцій"
        missing="Тип операції не знайдено"
      >
        {() => null}
      </QueryState>
    </Page>
  );
}

// The header shows the record's actions while the basis form is clean and the form's own once it
// is dirty, so a type is never deleted or deactivated over unsaved edits.
function LoadedCard({ operationType }: { readonly operationType: OperationTypeDto }) {
  const basis = useOperationTypeBasisForm(operationType);
  return (
    <FormProvider {...basis.form}>
      <Page
        stickyHeader
        backTo="/settings"
        backSearch={{ tab: 'operation-types' }}
        title={operationType.name}
        subtitle={
          <>
            <span>Картка типу операції · {primitiveWithGroup(operationType.primitive)}</span>
            {operationType.isActive ? (
              <Tag color="green">Активний</Tag>
            ) : (
              <Tag aria-label="Неактивний тип">Неактивний</Tag>
            )}
          </>
        }
        actions={
          basis.isDirty ? (
            <>
              <Button onClick={basis.discard}>Скасувати зміни</Button>
              <Button type="primary" loading={basis.isSaving} onClick={basis.save}>
                Зберегти підстави
              </Button>
            </>
          ) : (
            <OperationTypeRecordActions operationType={operationType} />
          )
        }
      >
        <Row gutter={[16, 16]} align="top">
          <Col xs={24} xl={16}>
            <OperationTypeBasisSection readOnly={!operationType.isActive} onSubmit={basis.save} />
          </Col>
          <Col xs={24} xl={8}>
            <Flex vertical gap={16}>
              <OperationTypeNameForm operationType={operationType} />
              <OperationTypeUsage operationTypeId={operationType.id} />
            </Flex>
          </Col>
        </Row>
      </Page>
    </FormProvider>
  );
}
