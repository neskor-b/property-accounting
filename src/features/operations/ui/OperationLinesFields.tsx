import { Button, Flex, Form, Input, Typography } from 'antd';
import { useEffect } from 'react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
} from 'react-hook-form';
import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';
import { formatQuantity } from '../../../renderer/lib/utils';
import { InventoryItemSelect, useInventoryCardQuery } from '../../inventory';
import { useAvailableBalancesQuery } from '../api/operation-api';
import type { OperationFormInput, OperationFormValues } from '../model/operation-form-schema';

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
export function OperationLinesFields({ control, errors, primitive, onResolveLabel }: OperationLinesFieldsProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const lines = useWatch({ control, name: 'lines' });
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');

  // One batched query for every row's available balance, not one query per row (Task 4 built the
  // batched endpoint precisely so this screen would not issue N+1 requests). INCOMING has no
  // source at all, so the query stays disabled rather than running against an empty holder.
  const availableBalances = useAvailableBalancesQuery(
    primitive !== null && primitive !== 'INCOMING' && sourceLocationId !== '' && inventoryItemIds.length > 0
      ? { inventoryItemIds, locationId: sourceLocationId, personId: sourcePersonId === '' ? null : sourcePersonId }
      : null,
  );

  return (
    <Form.Item label="Рядки майна">
      <Flex vertical gap="small">
        {fields.map((field, index) => (
          <OperationLineRow
            key={field.id}
            index={index}
            control={control}
            errors={errors}
            primitive={primitive}
            availableBalances={availableBalances.data ?? null}
            canRemove={fields.length > 1}
            onRemove={() => remove(index)}
            onResolveLabel={onResolveLabel}
          />
        ))}
        <Button onClick={() => append({ inventoryItemId: '', quantity: '' })}>Додати рядок</Button>
      </Flex>
    </Form.Item>
  );
}

type OperationLineRowProps = {
  readonly index: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly availableBalances: readonly AvailableBalanceDto[] | null;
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
  canRemove,
  onRemove,
  onResolveLabel,
}: OperationLineRowProps) {
  const inventoryItemId = useWatch({ control, name: `lines.${index}.inventoryItemId` });
  // Safe against an empty id: `inventoryCardOptions` disables the query when `inventoryId === ''`
  // (Task 8's change to inventory-api.ts), so an unfilled row never fires a spurious IPC call.
  // Known, deliberate exception to the N+1 rule decision 46 documents for balances (docs/architecture.md
  // "Доступний залишок — один запит на тримача"): this row still fetches a full card per row just to
  // resolve its own label/unit, scoped and revisited as recorded there — not an oversight.
  const card = useInventoryCardQuery(inventoryItemId);
  const fallbackLabel = card.data ? `${card.data.inventoryNumber} — ${card.data.name}` : null;

  // Following an authoritative value that arrives later (docs/rules/renderer.md §8): the card
  // query resolves after the row already rendered with just an id, and the parent's label map
  // (used by the consequence preview) has no other way to learn this row's display name.
  useEffect(() => {
    if (card.data) {
      onResolveLabel(inventoryItemId, `${card.data.inventoryNumber} — ${card.data.name}`);
    }
  }, [card.data, inventoryItemId, onResolveLabel]);

  const lineErrors = errors.lines?.[index];
  const balanceEntry =
    primitive === null || primitive === 'INCOMING'
      ? null
      : (availableBalances ?? []).find((balance) => balance.inventoryItemId === inventoryItemId) ?? null;
  const availableText =
    balanceEntry === null ? '—' : formatQuantity(balanceEntry.quantityMilli, card.data?.unit ?? '');

  return (
    <Flex gap="small" align="flex-start">
      <Form.Item
        label={index === 0 ? 'Майно' : undefined}
        validateStatus={lineErrors?.inventoryItemId ? 'error' : ''}
        help={lineErrors?.inventoryItemId?.message}
        style={{ flex: 2, marginBottom: 0 }}
      >
        <Controller
          control={control}
          name={`lines.${index}.inventoryItemId`}
          render={({ field }) => (
            <InventoryItemSelect
              id={`operation-line-${index}-inventory`}
              label="Майно"
              value={field.value}
              fallbackLabel={fallbackLabel}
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
        style={{ flex: 1, marginBottom: 0 }}
      >
        <Controller
          control={control}
          name={`lines.${index}.quantity`}
          render={({ field }) => (
            <Input
              id={`operation-line-${index}-quantity`}
              aria-label="Кількість"
              inputMode="decimal"
              addonAfter={card.data?.unit}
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
    </Flex>
  );
}
