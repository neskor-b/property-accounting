import { Button, Card, Flex, Result, Steps } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { FormProvider, useForm, useFormContext, type FieldPath } from 'react-hook-form';
import { LoadingState, Page, QueryState } from '../../../../renderer/lib/components';
import { useSaveFailure, useQueryFailureNotice } from '../../../../renderer/lib/notifications';
import { missingMappings } from '../../../../shared/excel-import/contract';
import {
  useCommitImportMutation,
  useImportPreviewQuery,
  useReconcileQuery,
} from '../../api/excel-import-api';
import {
  commitRequestOf,
  defaultImportFormValues,
  hasRejectedDecisions,
  importRequestOf,
  reconcileRequestOf,
  type ImportFormValues,
} from '../../model/import-form';
import { useBackupGuard } from '../../../data';
import { basisFailureFields, hasRequiredBasisDocuments } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import { useImportFlow } from '../../model/useImportFlow';
import { useImportFormValues } from '../../model/useImportFormValues';
import { useStatementSource } from '../../model/useStatementSource';
import { ImportReview } from '../../ui/ImportReview';
import { ImportSettings } from '../../ui/ImportSettings';
import { ReconcileResultView } from '../../ui/ReconcileResultView';
import { SourceStep } from '../../ui/SourceStep';

/** The import: file and columns, optional reconciliation, parameters and agreement, result. */
export function ImportPage() {
  const form = useForm<ImportFormValues>({ defaultValues: defaultImportFormValues() });
  return (
    <FormProvider {...form}>
      <ImportScreen />
    </FormProvider>
  );
}

const stepIndex = { COLUMNS: 0, RECONCILE: 1, SETTINGS: 2, DONE: 3 } as const;

function ImportScreen() {
  const flow = useImportFlow();
  const source = useStatementSource();
  const navigate = useNavigate();
  const { setError } = useFormContext<ImportFormValues>();
  const saveFailure = useSaveFailure({ setError, message: 'Не вдалося виконати імпорт' });
  const { guard } = useBackupGuard();
  // The review follows every decision, override and parameter the form holds, and the request is
  // built from these values, so the screen and the query never disagree.
  const values = useImportFormValues();
  const commit = useCommitImportMutation();
  const operationTypes = useOperationTypes();

  const columnsReady =
    source.file !== undefined && missingMappings(values.mapping, 'IMPORT').length === 0;

  const review = useImportPreviewQuery(
    flow.state.step === 'SETTINGS' ? importRequestOf(values) : null,
  );
  const reconciliation = useReconcileQuery(
    flow.state.step === 'RECONCILE' ? reconcileRequestOf(values) : null,
  );

  useQueryFailureNotice(flow.registryIsEmpty.error, {
    key: 'excel-import:registry',
    message: 'Не вдалося перевірити облік',
  });
  useQueryFailureNotice(reconciliation.error, {
    key: 'excel-import:reconcile',
    message: 'Не вдалося звірити файл з обліком',
  });

  // Only the settings step reads the review. `keepPreviousData` may still hold an older result
  // while a changed request is recomputed, and a refetch of the same request (after a refused
  // import) may replace it: neither may enable the import, because `commitRequestOf` confirms the
  // packages of exactly the review on screen.
  const readyReview =
    flow.state.step === 'SETTINGS' && !review.isPlaceholderData && !review.isFetching
      ? review.data
      : undefined;
  const needsReceipt = review.data === undefined || review.data.totals.receipts > 0;
  const needsWriteOff = (review.data?.totals.writeOffs ?? 0) > 0;
  const { parameters } = values;
  const typeOf = (id: string) => operationTypes.data?.find((type) => type.id === id);
  const receiptType = typeOf(parameters.operationTypeId);
  const writeOffType = typeOf(parameters.writeOffOperationTypeId);
  const receiptReady =
    !needsReceipt ||
    (receiptType !== undefined &&
      hasRequiredBasisDocuments(
        receiptType.basisDocuments,
        parameters.basisDocuments,
        receiptType.basisDocumentGroups,
      ));
  const writeOffReady =
    !needsWriteOff ||
    (writeOffType !== undefined &&
      hasRequiredBasisDocuments(
        writeOffType.basisDocuments,
        parameters.writeOffBasisDocuments,
        writeOffType.basisDocumentGroups,
      ));
  const parametersReady = receiptReady && writeOffReady;
  const nothingToWrite =
    readyReview === undefined ||
    readyReview.totals.receipts +
      readyReview.totals.writeOffs +
      readyReview.totals.cardsEnriched ===
      0;
  const staleDecisions = review.data !== undefined && hasRejectedDecisions(review.data);

  async function runImport(): Promise<void> {
    if (readyReview === undefined) return;
    const { newCards, receipts, writeOffs, cardsEnriched } = readyReview.totals;
    const request = commitRequestOf(values, readyReview);
    try {
      await guard({
        reason: 'EXCEL_IMPORT',
        scale: { newCards, cardsEnriched, receipts, writeOffs },
        run: async () => flow.finish(await commit.mutateAsync(request)),
      });
    } catch (error) {
      saveFailure(error, (failure) => {
        const fields = [
          ...(needsReceipt && receiptType
            ? [
                {
                  type: receiptType,
                  path: 'parameters.basisDocuments',
                  choice: parameters.basisDocuments,
                },
              ]
            : []),
          ...(needsWriteOff && writeOffType
            ? [
                {
                  type: writeOffType,
                  path: 'parameters.writeOffBasisDocuments',
                  choice: parameters.writeOffBasisDocuments,
                },
              ]
            : []),
        ].flatMap(({ type, path, choice }) => {
          const knownTypes = new Set([
            ...type.basisDocuments.map((rule) => rule.documentTypeId),
            ...Object.keys(choice),
          ]);
          return (basisFailureFields(failure, path, type.basisDocumentGroups) ?? []).filter(
            (field) =>
              field.startsWith(`${path}GroupFields.`) ||
              knownTypes.has(field.slice(path.length + 1)),
          );
        });
        return fields as readonly FieldPath<ImportFormValues>[];
      });
    }
  }

  const actions =
    flow.state.step === 'COLUMNS' ? (
      <Button
        type="primary"
        disabled={!columnsReady || flow.registryIsEmpty.isLoading}
        onClick={flow.afterColumns}
      >
        Далі
      </Button>
    ) : flow.state.step === 'RECONCILE' ? (
      <Flex gap={8}>
        <Button onClick={flow.toColumns}>Назад</Button>
        <Button type="primary" onClick={flow.toSettings}>
          До налаштувань імпорту
        </Button>
      </Flex>
    ) : flow.state.step === 'SETTINGS' ? (
      <Flex gap={8}>
        <Button onClick={flow.toColumns}>До колонок</Button>
        <Button
          type="primary"
          loading={commit.isPending}
          disabled={!parametersReady || nothingToWrite || staleDecisions}
          onClick={() => void runImport()}
        >
          Імпортувати
        </Button>
      </Flex>
    ) : undefined;

  return (
    <Page
      stickyHeader={false}
      backTo="/tools"
      title="Імпорт з Excel"
      subtitle="Картки й надходження з відомості довільної форми зі звіркою й узгодженням перед записом"
      actions={actions}
    >
      <Flex vertical gap={16}>
        <Steps
          size="small"
          current={stepIndex[flow.state.step]}
          items={[
            { title: 'Файл і колонки' },
            { title: 'Звірка' },
            { title: 'Налаштування й узгодження' },
            { title: 'Результат' },
          ]}
        />

        {flow.state.step === 'COLUMNS' ? (
          <Card>
            <SourceStep mode="IMPORT" source={source} />
          </Card>
        ) : null}

        {flow.state.step === 'RECONCILE' ? (
          <Card title="Звірка файла з обліком">
            {reconciliation.isLoading ? (
              <LoadingState description="Звіряємо…" />
            ) : reconciliation.data === undefined ? null : (
              <ReconcileResultView result={reconciliation.data} />
            )}
          </Card>
        ) : null}

        {flow.state.step === 'SETTINGS' ? (
          <Flex vertical gap={16}>
            <Card title="Параметри імпорту">
              <ImportSettings needsReceipt={needsReceipt} needsWriteOff={needsWriteOff} />
            </Card>
            <Card title="Перегляд і узгодження">
              <QueryState
                query={{ data: review.data, isLoading: review.isLoading, isError: review.isError }}
                loading="Готуємо перегляд…"
                failed="Не вдалося підготувати перегляд імпорту"
              >
                {(preview) => <ImportReview review={preview} />}
              </QueryState>
            </Card>
          </Flex>
        ) : null}

        {flow.state.step === 'DONE' ? (
          <Result
            status="success"
            title="Імпорт завершено"
            subTitle={`Нових карток: ${flow.state.result.newCards}; доповнено карток: ${flow.state.result.cardsEnriched}; надходжень: ${flow.state.result.receipts}; технічних списань: ${flow.state.result.writeOffs}; рядків без руху майна: ${flow.state.result.rowsSkipped}`}
            extra={
              <Button type="primary" onClick={() => void navigate({ to: '/inventory' })}>
                До списку майна
              </Button>
            }
          />
        ) : null}
      </Flex>
    </Page>
  );
}
