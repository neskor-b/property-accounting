import { Button, Flex, Form, Input, Typography } from 'antd';
import { useEffect } from 'react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
} from 'react-hook-form';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatQuantity } from '../../../../renderer/lib/utils';
import {
  formatInventoryItemLabel,
  InventoryItemSelect,
  useInventorySummariesQuery,
} from '../../../inventory';
import { useAvailableBalancesQuery } from '../../api/operation-api';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';

type OperationLinesFieldsProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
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
  onResolveLabel,
}: OperationLinesFieldsProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');
  // A summary carries the label and unit that every line needs. Unlike the balance query below,
  // this reuses the existing inventory search `ids` filter, so one operation still means one IPC
  // request instead of one per row.
  const inventorySummaries = useInventorySummariesQuery(inventoryItemIds);
  const summariesById = new Map(
    (inventorySummaries.data ?? []).map((summary) => [summary.id, summary]),
  );

  // One batched query for every row's available balance, not one query per row (Task 4 built the
  // batched endpoint precisely so this screen would not issue N+1 requests). INCOMING has no
  // source at all, so the query stays disabled rather than running against an empty holder.
  const availableBalances = useAvailableBalancesQuery(
    primitive !== null &&
      primitive !== 'INCOMING' &&
      sourceLocationId !== '' &&
      inventoryItemIds.length > 0
      ? {
          inventoryItemIds,
          locationId: sourceLocationId,
          personId: sourcePersonId === '' ? null : sourcePersonId,
        }
      : null,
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
          availableBalances={availableBalances.data ?? null}
          inventorySummary={summariesById.get(lines[index]?.inventoryItemId ?? '') ?? null}
          inventorySummaryError={inventorySummaries.error}
          canRemove={fields.length > 1}
          onRemove={() => remove(index)}
          onResolveLabel={onResolveLabel}
        />
      ))}
      <Button onClick={() => append({ inventoryItemId: '', quantity: '' })}>Додати рядок</Button>
    </Flex>
  );
}

type OperationLineRowProps = {
  readonly index: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly availableBalances: readonly AvailableBalanceDto[] | null;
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
  availableBalances,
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
  const balanceEntry =
    primitive === null || primitive === 'INCOMING'
      ? null
      : ((availableBalances ?? []).find((balance) => balance.inventoryItemId === inventoryItemId) ??
        null);
  const availableText =
    balanceEntry === null
      ? '—'
      : formatQuantity(balanceEntry.quantityMilli, summaryData?.unit ?? '');

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 2.5fr) minmax(150px, 1fr) minmax(130px, 0.8fr) auto',
        gap: 12,
        alignItems: 'end',
        width: '100%',
      }}
    >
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
        label={index === 0 ? 'Кількість' : undefined}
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
              aria-label="Кількість"
              inputMode="decimal"
              addonAfter={summaryData?.unit}
              {...field}
            />
          )}
        />
      </Form.Item>
      <Form.Item label={index === 0 ? 'Доступно у джерела' : undefined} style={{ marginBottom: 0 }}>
        <Typography.Text>{availableText}</Typography.Text>
      </Form.Item>
      <Form.Item label={index === 0 ? ' ' : undefined} style={{ marginBottom: 0 }}>
        <Button danger disabled={!canRemove} onClick={onRemove}>
          Видалити рядок
        </Button>
      </Form.Item>
    </div>
  );
}
