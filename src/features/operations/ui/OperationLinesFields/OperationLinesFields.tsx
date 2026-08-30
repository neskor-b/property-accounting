import { DeleteOutlined } from '@ant-design/icons';
import { Button, Flex, Form, Input, Typography } from 'antd';
import { useEffect } from 'react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
} from 'react-hook-form';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatQuantity } from '../../../../renderer/lib/utils';
import {
  formatInventoryItemLabel,
  InventoryItemSelect,
  useInventorySummariesQuery,
} from '../../../inventory';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';
import type { PostingConsequence } from '../../model/posting-consequences';
import styles from './OperationLinesFields.module.css';

type OperationLinesFieldsProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly consequences: readonly PostingConsequence[];
  readonly sourcePreviewReady: boolean;
  readonly destinationPreviewReady: boolean;
  readonly sourcePreviewLoading: boolean;
  readonly sourcePreviewFailed: boolean;
  readonly destinationPreviewLoading: boolean;
  readonly destinationPreviewFailed: boolean;
  // OperationForm owns the resolved-label map (it is also the one place calling
  // `postingConsequences`, which needs it); this component only forwards the callback to each row.
  readonly onResolveLabel: (inventoryItemId: string, label: string) => void;
};

/**
 * React Hook Form's `useFieldArray` is the only correct mechanism here — Ant Design's `Form.List`
 * would make its own validation/state a second owner of the same array, which CLAUDE.md forbids.
 */
export function OperationLinesFields({
  control,
  errors,
  primitive,
  consequences,
  sourcePreviewReady,
  destinationPreviewReady,
  sourcePreviewLoading,
  sourcePreviewFailed,
  destinationPreviewLoading,
  destinationPreviewFailed,
  onResolveLabel,
}: OperationLinesFieldsProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');
  // A summary carries the label and unit that every line needs. This reuses the existing inventory
  // search `ids` filter, so one operation still means one IPC request instead of one per row.
  const inventorySummaries = useInventorySummariesQuery(inventoryItemIds);
  const summariesById = new Map(
    (inventorySummaries.data ?? []).map((summary) => [summary.id, summary]),
  );

  return (
    <Flex vertical gap="small" style={{ width: '100%' }}>
      {fields.map((field, index) => (
        <OperationLineRow
          key={field.id}
          index={index}
          control={control}
          errors={errors}
          primitive={primitive}
          consequences={consequences.filter((consequence) => consequence.lineIndex === index)}
          sourcePreviewReady={sourcePreviewReady}
          destinationPreviewReady={destinationPreviewReady}
          sourcePreviewLoading={sourcePreviewLoading}
          sourcePreviewFailed={sourcePreviewFailed}
          destinationPreviewLoading={destinationPreviewLoading}
          destinationPreviewFailed={destinationPreviewFailed}
          inventorySummary={summariesById.get(lines[index]?.inventoryItemId ?? '') ?? null}
          inventorySummaryError={inventorySummaries.error}
          canRemove={fields.length > 1}
          onRemove={() => remove(index)}
          onResolveLabel={onResolveLabel}
        />
      ))}
      <Button type="dashed" onClick={() => append({ inventoryItemId: '', quantity: '' })}>
        Додати майно
      </Button>
      <Typography.Text type="secondary">
        Розрахунок використовує поточні залишки, а не стан на дату операції.
      </Typography.Text>
    </Flex>
  );
}

type OperationLineRowProps = {
  readonly index: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly consequences: readonly PostingConsequence[];
  readonly sourcePreviewReady: boolean;
  readonly destinationPreviewReady: boolean;
  readonly sourcePreviewLoading: boolean;
  readonly sourcePreviewFailed: boolean;
  readonly destinationPreviewLoading: boolean;
  readonly destinationPreviewFailed: boolean;
  readonly inventorySummary: InventorySummaryDto | null;
  readonly inventorySummaryError: Error | null;
  readonly canRemove: boolean;
  readonly onRemove: () => void;
  readonly onResolveLabel: (inventoryItemId: string, label: string) => void;
};

// Not exported: tightly coupled to `useFieldArray` above and not reusable outside it.
function OperationLineRow({
  index,
  control,
  errors,
  primitive,
  consequences,
  sourcePreviewReady,
  destinationPreviewReady,
  sourcePreviewLoading,
  sourcePreviewFailed,
  destinationPreviewLoading,
  destinationPreviewFailed,
  inventorySummary,
  inventorySummaryError,
  canRemove,
  onRemove,
  onResolveLabel,
}: OperationLineRowProps) {
  const inventoryItemId = useWatch({ control, name: `lines.${index}.inventoryItemId` });
  const summaryData = inventorySummary;

  // Following an authoritative value that arrives later (docs/rules/renderer.md §8): the summary
  // query resolves after the row already rendered with just an id, and the parent's label map
  // (used by the consequence preview) has no other way to learn this row's display name.
  useEffect(() => {
    if (summaryData) {
      onResolveLabel(inventoryItemId, formatInventoryItemLabel(summaryData));
    }
  }, [summaryData, inventoryItemId, onResolveLabel]);

  const lineErrors = errors.lines?.[index];
  const sourceConsequence = consequences.find((row) => row.holder === 'SOURCE') ?? null;
  const destinationConsequence = consequences.find((row) => row.holder === 'DESTINATION') ?? null;

  return (
    <div className={styles.lineRow}>
      <Form.Item
        label={index === 0 ? 'Майно' : undefined}
        validateStatus={lineErrors?.inventoryItemId ? 'error' : ''}
        help={lineErrors?.inventoryItemId?.message}
        style={{ marginBottom: 0 }}
      >
        <Controller
          control={control}
          name={`lines.${index}.inventoryItemId`}
          render={({ field }) => (
            <InventoryItemSelect
              id={`operation-line-${index}-inventory`}
              label="Майно"
              value={field.value}
              selectedItem={summaryData}
              // The parent owns one summary query for all rows. Forward its Ukrainian failure
              // through the provided-selection source instead of quietly showing a bare id.
              selectedItemError={inventoryItemId === '' ? null : inventorySummaryError}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={false}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label={index === 0 ? 'Кількість в операції' : undefined}
        validateStatus={lineErrors?.quantity ? 'error' : ''}
        help={lineErrors?.quantity?.message}
        style={{ marginBottom: 0 }}
      >
        <Controller
          control={control}
          name={`lines.${index}.quantity`}
          render={({ field }) => (
            <Input
              id={`operation-line-${index}-quantity`}
              aria-label="Кількість в операції"
              inputMode="decimal"
              addonAfter={summaryData?.unit}
              {...field}
            />
          )}
        />
      </Form.Item>
      <Form.Item label={index === 0 ? 'Зміна залишку' : undefined} style={{ marginBottom: 0 }}>
        <div className={styles.balanceChanges}>
          {primitive === 'TRANSFER' || primitive === 'OUTGOING' ? (
            <BalanceChange
              label="Звідки"
              consequence={sourceConsequence}
              unit={summaryData?.unit ?? ''}
              ready={sourcePreviewReady}
              loading={sourcePreviewLoading}
              failed={sourcePreviewFailed}
            />
          ) : null}
          {primitive === 'INCOMING' || primitive === 'TRANSFER' ? (
            <BalanceChange
              label="Куди"
              consequence={destinationConsequence}
              unit={summaryData?.unit ?? ''}
              ready={destinationPreviewReady}
              loading={destinationPreviewLoading}
              failed={destinationPreviewFailed}
            />
          ) : null}
          {primitive === null ? (
            <Typography.Text type="secondary">Оберіть тип операції</Typography.Text>
          ) : null}
        </div>
      </Form.Item>
      <Form.Item label={index === 0 ? ' ' : undefined} style={{ marginBottom: 0 }}>
        <Button
          type="text"
          danger
          aria-label={`Видалити рядок майна ${index + 1}`}
          icon={<DeleteOutlined aria-hidden="true" />}
          disabled={!canRemove}
          onClick={onRemove}
        />
      </Form.Item>
    </div>
  );
}

function BalanceChange({
  label,
  consequence,
  unit,
  ready,
  loading,
  failed,
}: {
  readonly label: 'Звідки' | 'Куди';
  readonly consequence: PostingConsequence | null;
  readonly unit: string;
  readonly ready: boolean;
  readonly loading: boolean;
  readonly failed: boolean;
}) {
  let value = '—';
  if (failed) {
    value = 'Не вдалося розрахувати';
  } else if (loading) {
    value = 'Розрахунок…';
  } else if (ready && consequence !== null && consequence.requestedMilli > 0) {
    value = `${formatQuantity(consequence.availableMilli, unit)} → ${formatQuantity(consequence.afterMilli, unit)}`;
  }

  return (
    <div className={styles.balanceChange}>
      <Typography.Text className={styles.balanceChangeLabel}>{label}: було → після</Typography.Text>
      <Typography.Text type={failed || consequence?.isNegative ? 'danger' : undefined}>
        {value}
      </Typography.Text>
    </div>
  );
}
