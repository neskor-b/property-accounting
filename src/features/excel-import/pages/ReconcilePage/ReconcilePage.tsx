import { Button, Card, Flex } from 'antd';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { EmptyState, LoadingState, Page, QueryState } from '../../../../renderer/lib/components';
import { useQueryFailureNotice } from '../../../../renderer/lib/notifications';
import {
  missingMappings,
  type ExcelReconcileRequest,
} from '../../../../shared/excel-import/contract';
import { useReconcileQuery, useRegistryIsEmptyQuery } from '../../api/excel-import-api';
import {
  defaultImportFormValues,
  reconcileRequestOf,
  type ImportFormValues,
} from '../../model/import-form';
import { useImportFormValues } from '../../model/useImportFormValues';
import { useStatementSource } from '../../model/useStatementSource';
import { ReconcileResultView } from '../../ui/ReconcileResultView';
import { SourceStep } from '../../ui/SourceStep';

/** The standalone reconciliation: pick a file, bind its columns, compare it with the registry. Writes nothing. */
export function ReconcilePage() {
  const form = useForm<ImportFormValues>({ defaultValues: defaultImportFormValues() });
  return (
    <FormProvider {...form}>
      <ReconcileScreen />
    </FormProvider>
  );
}

function ReconcileScreen() {
  const registryIsEmpty = useRegistryIsEmptyQuery();
  const source = useStatementSource();
  const values = useImportFormValues();
  const currentRequest = reconcileRequestOf(values);
  const [requested, setRequested] = useState<ExcelReconcileRequest | null>(null);
  // The result belongs to the inputs it was asked for; any later change of file, sheet, heading
  // row or mapping makes it stale, and a stale result is neither shown nor refetched.
  const isCurrent =
    requested !== null && JSON.stringify(requested) === JSON.stringify(currentRequest);
  const reconciliation = useReconcileQuery(isCurrent ? requested : null);
  useQueryFailureNotice(reconciliation.error, {
    key: 'excel-import:reconcile',
    message: 'Не вдалося звірити файл з обліком',
  });
  const canReconcile =
    source.file !== undefined && missingMappings(values.mapping, 'RECONCILE').length === 0;

  return (
    <Page
      stickyHeader={false}
      backTo="/tools"
      title="Звірка з відомістю"
      subtitle="Порівняйте зовнішню відомість Excel з обліком: нічого не записується"
      actions={
        registryIsEmpty.data === false ? (
          <Button
            type="primary"
            disabled={!canReconcile}
            loading={isCurrent && reconciliation.isFetching}
            onClick={() => setRequested(currentRequest)}
          >
            Звірити
          </Button>
        ) : undefined
      }
    >
      <QueryState
        query={{
          data: registryIsEmpty.data,
          isLoading: registryIsEmpty.isLoading,
          isError: registryIsEmpty.isError,
        }}
        loading="Перевіряємо облік…"
        failed="Не вдалося перевірити облік"
      >
        {(isEmpty) =>
          isEmpty ? (
            <Flex vertical align="center" gap={12}>
              <EmptyState description="В обліку ще немає майна — звіряти нема з чим" />
              <Link to="/tools/excel-import">Перейти до імпорту з Excel</Link>
            </Flex>
          ) : (
            <Flex vertical gap={16}>
              <Card>
                <SourceStep mode="RECONCILE" source={source} />
              </Card>
              {!isCurrent ? null : reconciliation.isLoading ? (
                <LoadingState description="Звіряємо…" />
              ) : reconciliation.data === undefined ? null : (
                <Card title="Результат звірки">
                  <ReconcileResultView result={reconciliation.data} />
                </Card>
              )}
            </Flex>
          )
        }
      </QueryState>
    </Page>
  );
}
