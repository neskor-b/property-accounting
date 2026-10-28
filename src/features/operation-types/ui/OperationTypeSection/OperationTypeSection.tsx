import { catalogTableProps, type CatalogPagination } from '../../../../renderer/lib/catalog-table';
import { Button, Empty, Flex, Table, Typography } from 'antd';
import type { ReactNode } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { ReferenceNameModal } from '../../../references';
import {
  useCreateOperationType,
  useOperationTypes,
  useRenameOperationType,
  useSetBasisDocuments,
} from '../../api/operation-type-api';
import { AllowedDocumentTypesModal } from '../AllowedDocumentTypesModal';
import { OperationTypeCreateModal } from '../OperationTypeCreateModal';
import { operationTypeColumns } from './operation-type-columns';

type OperationTypeSectionProps = {
  readonly query: string;
  readonly pagination: CatalogPagination;
  readonly searchField: ReactNode;
};

export function OperationTypeSection({
  query,
  searchField,
  pagination,
}: OperationTypeSectionProps) {
  const catalog = useOperationTypes(true);
  const creation = useCreateOperationType();
  const rename = useRenameOperationType();
  const allowedTypes = useSetBasisDocuments();

  const creationModal = useModalTarget<true>();
  const renameModal = useModalTarget<OperationTypeDto>();
  const allowedModal = useModalTarget<OperationTypeDto>();

  function openCreate(): void {
    creation.reset();
    creationModal.open(true);
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типів операцій…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={publicErrorOf(catalog.error, 'Не вдалося завантажити типи операцій')?.message}
      />
    );
  }

  const allRows = catalog.data ?? [];
  const visibleRows = allRows.filter((row) => matchesNameQuery(row.name, query));
  // An empty table with a non-empty catalog means «the search found nothing», not «there are no records».
  const isSearchMiss = allRows.length > 0 && visibleRows.length === 0;

  const columns = operationTypeColumns({
    onEditAllowed: (type) => {
      allowedTypes.reset();
      allowedModal.open(type);
    },
    onRename: (type) => {
      rename.reset();
      renameModal.open(type);
    },
  });

  return (
    <section aria-labelledby="operation-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id="operation-types-title" level={4} style={{ margin: 0 }}>
            Типи операцій
          </Typography.Title>
          <InfoHint text="Механізм — рух майна або зміна його стану — обирається при створенні типу й далі незмінний: саме від нього залежить, як операція вплине на залишок." />
        </Flex>
        <Button type="primary" onClick={openCreate}>
          Створити тип операції
        </Button>
      </Flex>
      <div style={{ marginBottom: 16 }}>{searchField}</div>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={visibleRows}
        {...catalogTableProps(pagination)}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={`Нічого не знайдено за запитом «${query.trim()}»`}
            />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів операцій ще немає">
              <Button onClick={openCreate}>Створити тип операції</Button>
            </Empty>
          ),
        }}
      />
      <OperationTypeCreateModal
        key={`create-${creationModal.session}`}
        open={creationModal.target !== null}
        confirmLoading={creation.isPending}
        onSubmit={async (values) => {
          await creation.mutateAsync({ ...values, basisDocuments: [] });
          creationModal.close();
        }}
        onCancel={creationModal.close}
      />
      <ReferenceNameModal
        key={`rename-${renameModal.session}`}
        open={renameModal.target !== null}
        title="Перейменувати тип операції"
        okText="Перейменувати"
        initialValue={renameModal.target?.name ?? ''}
        confirmLoading={rename.isPending}
        onSubmit={async (name) => {
          if (!renameModal.target) return;
          await rename.mutateAsync({ operationTypeId: renameModal.target.id, name });
          renameModal.close();
        }}
        onCancel={renameModal.close}
      />
      {allowedModal.target ? (
        <AllowedDocumentTypesModal
          key={`allowed-${allowedModal.session}`}
          open
          operationTypeName={allowedModal.target.name}
          selectedIds={allowedModal.target.basisDocuments.map((rule) => rule.documentTypeId)}
          confirmLoading={allowedTypes.isPending}
          onSubmit={async (documentTypeIds) => {
            const target = allowedModal.target;
            if (!target) return;
            await allowedTypes.mutateAsync({
              operationTypeId: target.id,
              basisDocuments: documentTypeIds.map((documentTypeId) => ({
                documentTypeId,
                required:
                  target.basisDocuments.find((rule) => rule.documentTypeId === documentTypeId)
                    ?.required ?? false,
              })),
            });
            allowedModal.close();
          }}
          onCancel={allowedModal.close}
        />
      ) : null}
    </section>
  );
}
