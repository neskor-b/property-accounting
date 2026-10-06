import type { MovementPrimitive } from '../../../../shared/schemas';
import { operationTypesForPrimitive } from '../../model/operation-type-scope';
import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Card, Flex, Form, Space } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { InfoHint } from '../../../../renderer/lib/components';
import { parseQuantityMilli } from '../../../../renderer/lib/parse-quantity';
import { useOperationTypes } from '../../../operation-types';
import {
  buildOperationFormSchema,
  type OperationFormInput,
  type OperationFormValues,
} from '../../model/operation-form-schema';
import {
  changesServiceState,
  hasDestinationFields,
  lineLaunch,
  takesFromSource,
  UNSELECTED_SHARE,
} from '../../model/mechanism-sides';
import { operationSaveFailureField } from '../../model/operation-save-failure';
import { postingConsequences } from '../../model/posting-consequences';
import { useAvailableBalancesQuery } from '../../api/operation-api';
import { OperationHeaderFields } from '../OperationHeaderFields';
import { OperationHolderFields } from '../OperationHolderFields';
import { OperationLinesFields } from '../OperationLinesFields';
import styles from './OperationForm.module.css';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';

type OperationFormProps = {
  readonly mode: 'create' | 'edit';
  readonly primitiveScope?: MovementPrimitive | null;
  readonly defaultValues: OperationFormInput;
  readonly isSaving: boolean;
  readonly onSaveDraft: (values: OperationFormValues) => Promise<void>;
  readonly onSaveAndPost: (values: OperationFormValues) => Promise<void>;
};

function quantityMilliForPreview(quantity: string): number {
  // §9 / decision 51: цей прев'ю — швидкий відгук, не правило. Некоректна чи невказана кількість
  // рахується нулем замість падіння — саму помилку показує валідація схеми поруч із полем.
  const parsed = parseQuantityMilli(quantity);
  return parsed !== null && parsed > 0 ? parsed : 0;
}

export function OperationForm({
  mode,
  primitiveScope = null,
  defaultValues,
  isSaving,
  onSaveDraft,
  onSaveAndPost,
}: OperationFormProps) {
  const { notification } = AntdApp.useApp();
  const operationTypes = useOperationTypes();
  const scope = mode === 'create' ? primitiveScope : null;
  const availableTypes = operationTypesForPrimitive(operationTypes.data ?? [], scope);
  // React Hook Form itself is created once and never `reset` (docs/rules/renderer.md §5 — a failed
  // save keeps entered values), so a plain `useWatch` on this same `control`, further down, is
  // enough to read the currently selected primitive on every render.
  const {
    control,
    formState: { errors },
    handleSubmit,
    setError,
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
        availableTypes.find((type) => type.id === values.operationTypeId)?.primitive ?? scope;
      if (
        scope !== null &&
        values.operationTypeId !== '' &&
        !availableTypes.some((type) => type.id === values.operationTypeId)
      ) {
        return {
          values: {},
          errors: {
            operationTypeId: { type: 'validate', message: 'Виберіть тип операції для цієї дії' },
          },
        };
      }
      return zodResolver(buildOperationFormSchema({ primitive }))(values, context, options);
    },
    defaultValues,
  });

  const navigate = useNavigate();
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const selectedPrimitive =
    availableTypes.find((type) => type.id === operationTypeId)?.primitive ?? scope;

  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const destinationPersonId = useWatch({ control, name: 'destinationPersonId' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');

  // The inline preview needs both sides. Each side is one batched request for all selected items,
  // never one request per editable row.
  // Механізм стану читає частки свого тримача тим самим запитом джерела: з них рядок обирає
  // частку, і вони ж дають «було → стане».
  const sourceBalances = useAvailableBalancesQuery(
    takesFromSource(selectedPrimitive) && sourceLocationId !== '' && inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: sourceLocationId,
          personId: sourcePersonId === '' ? null : sourcePersonId,
        }
      : null,
  );
  const destinationBalances = useAvailableBalancesQuery(
    hasDestinationFields(selectedPrimitive) &&
      destinationLocationId !== '' &&
      inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: destinationLocationId,
          personId: destinationPersonId === '' ? null : destinationPersonId,
        }
      : null,
  );

  useEffect(() => {
    if (sourceBalances.error) {
      notification.error({
        key: 'operation-source-balance-preview-error',
        ...failureNotification(
          sourceBalances.error,
          'Не вдалося розрахувати залишки сторони вибуття',
        ),
      });
    }
  }, [notification, sourceBalances.error]);

  useEffect(() => {
    if (destinationBalances.error) {
      notification.error({
        key: 'operation-destination-balance-preview-error',
        ...failureNotification(
          destinationBalances.error,
          'Не вдалося розрахувати залишки сторони призначення',
        ),
      });
    }
  }, [destinationBalances.error, notification]);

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
            .map((line, lineIndex) => ({
              lineIndex,
              inventoryItemId: line.inventoryItemId,
              launch: lineLaunch(selectedPrimitive, line.serviceOperationId),
              label: resolvedLabels[line.inventoryItemId] ?? line.inventoryItemId,
              quantityMilli: quantityMilliForPreview(line.quantity),
            }))
            .filter(
              (line) =>
                line.inventoryItemId !== '' &&
                lines[line.lineIndex].serviceOperationId !== UNSELECTED_SHARE,
            ),
          sourceBalances: sourceBalances.data ?? [],
          destinationBalances: destinationBalances.data ?? [],
        });

  async function submit(
    values: OperationFormValues,
    save: (values: OperationFormValues) => Promise<void>,
  ): Promise<void> {
    try {
      await save(values);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти операцію');
      const failedField = failure ? operationSaveFailureField(failure.code) : null;
      if (failure && failedField) {
        setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти операцію'));
    }
  }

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
        <Card title="Основні дані" size="small" className={styles.card}>
          <OperationHeaderFields
            primitiveScope={scope}
            control={control}
            errors={errors}
            setValue={setValue}
          />
        </Card>

        <Card
          title={
            <Flex align="center" gap={6}>
              {changesServiceState(selectedPrimitive) ? 'Стан майна' : 'Рух майна'}
              <InfoHint
                text={
                  changesServiceState(selectedPrimitive)
                    ? 'Змінюється стан майна. Місце, відповідальна особа та загальна кількість залишаються тими самими.'
                    : 'Вкажіть місце та відповідальну особу, звідки майно вибуває або куди надходить.'
                }
              />
            </Flex>
          }
          size="small"
          className={styles.card}
        >
          <OperationHolderFields control={control} errors={errors} primitive={selectedPrimitive} />
        </Card>

        <Card
          title={
            selectedPrimitive === 'COMMISSION'
              ? 'Майно до введення в експлуатацію'
              : selectedPrimitive === 'DECOMMISSION'
                ? 'Майно до повернення на зберігання'
                : 'Майно в операції'
          }
          size="small"
          className={styles.card}
        >
          <OperationLinesFields
            control={control}
            errors={errors}
            primitive={selectedPrimitive}
            consequences={consequences}
            sourceShares={sourceBalances.data ?? []}
            sourcePreviewReady={
              sourceLocationId !== '' &&
              sourceBalances.data !== undefined &&
              !sourceBalances.isError
            }
            destinationPreviewReady={
              destinationLocationId !== '' &&
              destinationBalances.data !== undefined &&
              !destinationBalances.isError
            }
            sourcePreviewLoading={sourceBalances.isLoading}
            destinationPreviewLoading={destinationBalances.isLoading}
            onResolveLabel={handleResolveLabel}
          />
        </Card>
      </Space>

      <Space className={styles.actions} size="middle">
        <Button onClick={() => navigate({ to: '/operations' })}>Скасувати</Button>
        <Button loading={isSaving} onClick={handleSubmit((values) => submit(values, onSaveDraft))}>
          Зберегти чернетку
        </Button>
        <Button
          type="primary"
          loading={isSaving}
          onClick={handleSubmit((values) => submit(values, onSaveAndPost))}
        >
          {selectedPrimitive === 'COMMISSION'
            ? 'Провести введення в експлуатацію'
            : selectedPrimitive === 'DECOMMISSION'
              ? 'Провести повернення на зберігання'
              : 'Провести операцію'}
        </Button>
        <InfoHint
          text={
            changesServiceState(selectedPrimitive)
              ? 'Чернетка не змінює стан майна. Проведення одразу змінить стан зазначеної кількості; проведену операцію редагувати не можна.'
              : 'Чернетку можна редагувати й видаляти, залишків вона не змінює. Проведена операція змінює залишки й далі незмінна.'
          }
        />
      </Space>
    </Form>
  );
}
