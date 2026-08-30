import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Card, Empty, Form, Space } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { OperationCardDto, PublicError } from '../../../../shared/contracts';
import { parseQuantityMilli } from '../../../../renderer/lib/utils';
import { useOperationTypes } from '../../../operation-types';
import {
  buildOperationFormSchema,
  type OperationFormInput,
  type OperationFormValues,
} from '../../model/operation-form-schema';
import { operationSaveFailureField } from '../../model/operation-save-failure';
import { postingConsequences } from '../../model/posting-consequences';
import { useAvailableBalancesQuery } from '../../api/operation-api';
import { OperationConsequencesTable } from '../OperationConsequencesTable';
import { OperationHeaderFields } from '../OperationHeaderFields';
import { OperationHolderFields } from '../OperationHolderFields';
import { OperationLinesFields } from '../OperationLinesFields';
import styles from '../OperationForm.module.css';

type OperationFormProps = {
  readonly mode: 'create' | 'edit';
  readonly defaultValues: OperationFormInput;
  // Проведена `previous` (не чернетка) знімає свій старий вплив у прев'ю наслідків — §7.2,
  // реалізовано в `postingConsequences` (Task 7).
  readonly previous: OperationCardDto | null;
  readonly failure: PublicError | null;
  readonly isSaving: boolean;
  readonly onSaveDraft: (values: OperationFormValues) => void;
  readonly onSaveAndPost: (values: OperationFormValues) => void;
};

function quantityMilliForPreview(quantity: string): number {
  // §9 / decision 51: цей прев'ю — швидкий відгук, не правило. Некоректна чи невказана кількість
  // рахується нулем замість падіння — саму помилку показує валідація схеми поруч із полем.
  const parsed = parseQuantityMilli(quantity);
  return parsed !== null && parsed > 0 ? parsed : 0;
}

export function OperationForm({
  mode,
  defaultValues,
  previous,
  failure,
  isSaving,
  onSaveDraft,
  onSaveAndPost,
}: OperationFormProps) {
  const operationTypes = useOperationTypes();
  // React Hook Form itself is created once and never `reset` (docs/rules/renderer.md §5 — a failed
  // save keeps entered values), so a plain `useWatch` on this same `control`, further down, is
  // enough to read the currently selected primitive on every render.
  const {
    control,
    formState: { errors },
    handleSubmit,
    setValue,
  } = useForm<OperationFormInput, undefined, OperationFormValues>({
    // A custom resolver, not `zodResolver(buildOperationFormSchema({ primitive }))` directly:
    // `primitive` needs the *currently validated* `operationTypeId`, which only exists once this
    // very `useForm()` call returns a `control` — so it cannot be read via `useWatch(control, …)`
    // before this call without a circular reference. Reading `values.operationTypeId` from the
    // resolver's own argument sidesteps that entirely, and — unlike a `useMemo` capturing the
    // primitive known at mount — recomputes it from `operationTypes.data` fresh on every
    // validation call, which is the actual requirement (§3.2: the primitive decides which fields
    // are required, and it can change after mount).
    resolver: (values, context, options) => {
      const primitive =
        operationTypes.data?.find((type) => type.id === values.operationTypeId)?.primitive ?? null;
      return zodResolver(buildOperationFormSchema({ primitive }))(values, context, options);
    },
    defaultValues,
  });

  const navigate = useNavigate();
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const selectedPrimitive =
    operationTypes.data?.find((type) => type.id === operationTypeId)?.primitive ?? null;
  const failedField = failure ? operationSaveFailureField(failure.code) : null;

  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const destinationPersonId = useWatch({ control, name: 'destinationPersonId' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');

  // Same batched queries `OperationLinesFields` runs for its own "available at source" column —
  // an identical query key means TanStack Query serves both from one cached request, not two IPC
  // round trips. The preview needs both sides (unlike the line row, which only ever shows source).
  const sourceBalances = useAvailableBalancesQuery(
    selectedPrimitive !== null &&
      selectedPrimitive !== 'INCOMING' &&
      sourceLocationId !== '' &&
      inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: sourceLocationId,
          personId: sourcePersonId === '' ? null : sourcePersonId,
        }
      : null,
  );
  const destinationBalances = useAvailableBalancesQuery(
    selectedPrimitive !== null &&
      selectedPrimitive !== 'OUTGOING' &&
      destinationLocationId !== '' &&
      inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: destinationLocationId,
          personId: destinationPersonId === '' ? null : destinationPersonId,
        }
      : null,
  );

  // No component outside `InventoryItemSelect` exposes a chosen item's friendly label; the line
  // list resolves all selected rows in one summary batch and reports each result through this callback.
  // This form is the one place that both composes the line rows and calls `postingConsequences`,
  // so it is the natural, single owner of the resulting map (§1 — nothing duplicated across
  // owners). A stable identity matters: each row depends on this in a `useEffect` array, and a
  // fresh function every render (e.g. typing in the note field) would refire that effect for every
  // row on every keystroke.
  const [resolvedLabels, setResolvedLabels] = useState<Record<string, string>>({});
  const handleResolveLabel = useCallback((inventoryItemId: string, label: string) => {
    setResolvedLabels((current) =>
      current[inventoryItemId] === label ? current : { ...current, [inventoryItemId]: label },
    );
  }, []);

  const consequences =
    selectedPrimitive === null
      ? []
      : postingConsequences({
          primitive: selectedPrimitive,
          lines: lines
            .filter((line) => line.inventoryItemId !== '')
            .map((line) => ({
              inventoryItemId: line.inventoryItemId,
              label: resolvedLabels[line.inventoryItemId] ?? line.inventoryItemId,
              quantityMilli: quantityMilliForPreview(line.quantity),
            })),
          sourceBalances: sourceBalances.data ?? [],
          destinationBalances: destinationBalances.data ?? [],
          previous,
        });

  // Ant Design's Form supplies layout only (docs/rules/renderer.md §5); React Hook Form owns all
  // state, and two finishing actions (§8.3, крок 7) each carry their own intent instead of one
  // shared `onFinish`.
  return (
    <Form
      layout="vertical"
      aria-label={mode === 'create' ? 'Форма створення операції' : 'Форма редагування операції'}
      className={styles.form}
    >
      <Space direction="vertical" size="large" className={styles.stack}>
        <Card title="Тип і реквізити" size="small" className={styles.card}>
          <OperationHeaderFields
            control={control}
            errors={errors}
            failure={failure}
            setValue={setValue}
          />
        </Card>

        <Card title="Напрямок операції" size="small" className={styles.card}>
          <OperationHolderFields
            control={control}
            errors={errors}
            primitive={selectedPrimitive}
            failure={failure}
          />
        </Card>

        <Card title="Майно в операції" size="small" className={styles.card}>
          <OperationLinesFields
            control={control}
            errors={errors}
            primitive={selectedPrimitive}
            onResolveLabel={handleResolveLabel}
          />
        </Card>

        <Card title="Перевірка та проведення" size="small" className={styles.card}>
          {selectedPrimitive === null || consequences.length === 0 ? (
            <Empty
              description="Підсумок відобразиться після вибору типу операції та формування рядків майна."
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          ) : (
            <OperationConsequencesTable consequences={consequences} />
          )}
          {failure && failedField === null ? (
            <Alert type="error" showIcon title={failure.message} />
          ) : null}
        </Card>
      </Space>

      <Space className={styles.actions} size="middle">
        <Button onClick={() => navigate({ to: '/operations' })}>Скасувати</Button>
        {/* A POSTED operation is corrected (§7.2), never demoted back to a draft — that withdrawal
              path belongs to deletion (§7.3) with its own confirmation ceremony. Hidden here so
              "Зберегти чернетку" cannot silently un-post. */}
        {previous?.state === 'POSTED' ? null : (
          <Button loading={isSaving} onClick={handleSubmit((values) => onSaveDraft(values))}>
            Зберегти чернетку
          </Button>
        )}
        <Button
          type="primary"
          loading={isSaving}
          onClick={handleSubmit((values) => onSaveAndPost(values))}
        >
          Зберегти й провести
        </Button>
      </Space>
    </Form>
  );
}
