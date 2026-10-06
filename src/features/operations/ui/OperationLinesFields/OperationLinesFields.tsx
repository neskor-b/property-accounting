import { ArrowRightOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import {
  Controller,
  useController,
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
} from 'react-hook-form';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { InventorySearchRequest, MovementPrimitive } from '../../../../shared/schemas';
import { formatQuantity } from '../../../../renderer/lib/utils';
import {
  formatInventoryItemLabel,
  InventoryItemSelect,
  useInventorySummariesQuery,
} from '../../../inventory';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { changesServiceState, takesFromSource } from '../../model/mechanism-sides';
import {
  emptyOperationLine,
  type OperationFormInput,
  type OperationFormValues,
} from '../../model/operation-form-schema';
import type { PostingConsequence } from '../../model/posting-consequences';
import { useStoredShareLines } from '../../model/useStoredShareLines';
import { OperationShareField } from '../OperationShareField';
import styles from './OperationLinesFields.module.css';

type OperationLinesFieldsProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly consequences: readonly PostingConsequence[];
  /** Частки тримача джерела для всіх обраних номерів — з них рядок вибирає свою частку. */
  readonly sourceShares: readonly AvailableBalanceDto[];
  readonly sourcePreviewReady: boolean;
  readonly destinationPreviewReady: boolean;
  readonly sourcePreviewLoading: boolean;
  readonly destinationPreviewLoading: boolean;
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
  sourceShares,
  sourcePreviewReady,
  destinationPreviewReady,
  sourcePreviewLoading,
  destinationPreviewLoading,
  onResolveLabel,
}: OperationLinesFieldsProps) {
  const { notification } = AntdApp.useApp();
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' });
  const lines = useWatch({ control, name: 'lines' });
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const needsSource = takesFromSource(primitive);
  const isStateChange = changesServiceState(primitive);
  const withStoredShareLines = useStoredShareLines();
  const [isAddingStoredShares, setIsAddingStoredShares] = useState(false);
  const inventoryFilters = needsSource
    ? sourceLocationId === ''
      ? { ids: [] }
      : { locationId: sourceLocationId, personId: sourcePersonId || null }
    : undefined;
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');
  // A summary carries the label and unit that every line needs. This reuses the existing inventory
  // search `ids` filter, so one operation still means one IPC request instead of one per row.
  const inventorySummaries = useInventorySummariesQuery(inventoryItemIds);
  const summariesById = new Map(
    (inventorySummaries.data ?? []).map((summary) => [summary.id, summary]),
  );

  const balanceSides = balanceSidesOf(primitive);
  const sharesReady = sourcePreviewReady && !sourcePreviewLoading;

  async function addAllStoredShares(): Promise<void> {
    setIsAddingStoredShares(true);
    try {
      const { lines: nextLines, addedCount, isTruncated } = await withStoredShareLines(
        { locationId: sourceLocationId, personId: sourcePersonId === '' ? null : sourcePersonId },
        lines,
      );
      if (isTruncated) {
        notification.warning({
          title: 'Перевірено лише перші 200 карток тримача',
          description: 'Частки решти карток додайте рядками вручну.',
        });
      }
      if (addedCount === 0) {
        notification.info({ title: 'У тримача немає інших часток на зберіганні' });
        return;
      }
      replace(nextLines);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося прочитати частки тримача'));
    } finally {
      setIsAddingStoredShares(false);
    }
  }
  const gridClassName = `${styles.grid} ${balanceSides.length > 0 ? styles.withBalances : ''}`;

  return (
    <div className={styles.lines}>
      {/* Visual column titles only: every control and value below carries its own accessible name. */}
      <div className={`${gridClassName} ${styles.header}`} aria-hidden="true">
        <span className={styles.index}>№</span>
        <span className={styles.item}>Майно</span>
        <span className={styles.quantity}>Кількість</span>
        {balanceSides.length > 0 ? (
          <span className={styles.balances}>
            {balanceSides.map((side) => (
              <span key={side.holder}>{side.columnTitle}</span>
            ))}
          </span>
        ) : null}
      </div>
      {fields.map((field, index) => (
        <OperationLineRow
          key={field.id}
          index={index}
          className={`${gridClassName} ${styles.row}`}
          control={control}
          errors={errors}
          inventoryFilters={inventoryFilters}
          inventorySelectionDisabled={needsSource && sourceLocationId === ''}
          balanceSides={balanceSides}
          consequences={consequences.filter((consequence) => consequence.lineIndex === index)}
          primitive={primitive}
          itemShares={
            sharesReady && needsSource
              ? sourceShares.filter(
                  (share) => share.inventoryItemId === (lines[index]?.inventoryItemId ?? ''),
                )
              : null
          }
          sourcePreviewReady={sourcePreviewReady}
          destinationPreviewReady={destinationPreviewReady}
          sourcePreviewLoading={sourcePreviewLoading}
          destinationPreviewLoading={destinationPreviewLoading}
          inventorySummary={summariesById.get(lines[index]?.inventoryItemId ?? '') ?? null}
          inventorySummaryError={inventorySummaries.error}
          canRemove={fields.length > 1}
          onRemove={() => remove(index)}
          onResolveLabel={onResolveLabel}
        />
      ))}
      <div className={styles.footer}>
        {needsSource ? (
          <Typography.Text type="secondary">
            {sourceLocationId === ''
              ? isStateChange
                ? 'Спочатку виберіть тримача.'
                : 'Спочатку виберіть місце зберігання сторони вибуття.'
              : isStateChange
                ? 'Доступне майно вибраного тримача.'
                : 'Доступне майно вибраного місця зберігання та відповідальної особи сторони вибуття.'}
          </Typography.Text>
        ) : null}
        <Button
          type="dashed"
          block
          icon={<PlusOutlined aria-hidden="true" />}
          onClick={() => append(emptyOperationLine)}
        >
          Додати майно
        </Button>
        {primitive === 'COMMISSION' ? (
          <Button
            block
            disabled={sourceLocationId === ''}
            loading={isAddingStoredShares}
            onClick={() => void addAllStoredShares()}
          >
            Додати всі частки на зберіганні
          </Button>
        ) : null}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {primitive === null
            ? 'Зміну залишку буде показано після вибору типу операції.'
            : 'Розрахунок використовує поточні залишки, а не стан на дату операції.'}
        </Typography.Text>
      </div>
    </div>
  );
}

type BalanceSide = {
  readonly holder: PostingConsequence['holder'];
  readonly columnTitle: string;
  readonly cellLabel: string;
};

// Which balance columns a line shows is the same §3.2 rule that decides which holder sides the
// form draws: a transfer has both, incoming only the destination, outgoing only the source.
function balanceSidesOf(primitive: MovementPrimitive | null): readonly BalanceSide[] {
  switch (primitive) {
    case 'TRANSFER':
      return [
        { holder: 'SOURCE', columnTitle: 'Звідки: було → стане', cellLabel: 'Звідки:' },
        { holder: 'DESTINATION', columnTitle: 'Куди: було → стане', cellLabel: 'Куди:' },
      ];
    case 'OUTGOING':
      return [{ holder: 'SOURCE', columnTitle: 'Залишок: було → стане', cellLabel: 'Залишок:' }];
    case 'INCOMING':
      return [
        { holder: 'DESTINATION', columnTitle: 'Залишок: було → стане', cellLabel: 'Залишок:' },
      ];
    // Механізм стану не змінює кількість тримача; змінюється лише частка, з якої він бере.
    case 'COMMISSION':
    case 'DECOMMISSION':
      return [{ holder: 'SOURCE', columnTitle: 'Частка: було → стане', cellLabel: 'Частка:' }];
    case null:
      return [];
  }
}

type OperationLineRowProps = {
  readonly inventoryFilters: Pick<InventorySearchRequest, 'locationId' | 'personId' | 'ids'> | undefined;
  readonly inventorySelectionDisabled: boolean;
  readonly index: number;
  readonly className: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly balanceSides: readonly BalanceSide[];
  readonly consequences: readonly PostingConsequence[];
  readonly primitive: MovementPrimitive | null;
  /** Частки номера цього рядка в тримача джерела; `null` — ще не прочитано або джерела немає. */
  readonly itemShares: readonly AvailableBalanceDto[] | null;
  readonly sourcePreviewReady: boolean;
  readonly destinationPreviewReady: boolean;
  readonly sourcePreviewLoading: boolean;
  readonly destinationPreviewLoading: boolean;
  readonly inventorySummary: InventorySummaryDto | null;
  readonly inventorySummaryError: Error | null;
  readonly canRemove: boolean;
  readonly onRemove: () => void;
  readonly onResolveLabel: (inventoryItemId: string, label: string) => void;
};

// Not exported: tightly coupled to `useFieldArray` above and not reusable outside it.
function OperationLineRow({
  inventoryFilters,
  inventorySelectionDisabled,
  index,
  className,
  control,
  errors,
  balanceSides,
  consequences,
  primitive,
  itemShares,
  sourcePreviewReady,
  destinationPreviewReady,
  sourcePreviewLoading,
  destinationPreviewLoading,
  inventorySummary,
  inventorySummaryError,
  canRemove,
  onRemove,
  onResolveLabel,
}: OperationLineRowProps) {
  const inventoryItemId = useWatch({ control, name: `lines.${index}.inventoryItemId` });
  const { field: shareField } = useController({ control, name: `lines.${index}.serviceOperationId` });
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
  const lineNumber = index + 1;
  const unavailableAtSource = inventoryItemId !== '' && itemShares !== null && itemShares.length === 0;
  const unavailableMessage = changesServiceState(primitive)
    ? 'Цього майна немає в тримача. Виберіть інше майно або змініть тримача.'
    : 'Цього майна немає у вибраного джерела. Виберіть інше майно або змініть джерело.';
  const inventoryError = lineErrors?.inventoryItemId?.message
    ?? (unavailableAtSource ? unavailableMessage : undefined);

  return (
    <div className={className} role="group" aria-label={`Рядок майна ${lineNumber}`}>
      <span className={styles.index} aria-hidden="true">
        {lineNumber}
      </span>
      <div className={styles.item}>
        <Form.Item
          validateStatus={inventoryError ? 'error' : ''}
          help={inventoryError}
          style={{ marginBottom: 0 }}
        >
          <Controller
            control={control}
            name={`lines.${index}.inventoryItemId`}
            render={({ field }) => (
              <InventoryItemSelect
                filters={inventoryFilters}
                id={`operation-line-${index}-inventory`}
                label="Майно"
                value={field.value}
                selectedItem={summaryData}
                // The parent owns one summary query for all rows. Forward its Ukrainian failure
                // through the provided-selection source instead of quietly showing a bare id.
                selectedItemError={inventoryItemId === '' ? null : inventorySummaryError}
                onChange={(next) => {
                  field.onChange(next);
                  // Частка належить номеру: інший номер починає з частки на зберіганні.
                  shareField.onChange('');
                }}
                onBlur={field.onBlur}
                disabled={inventorySelectionDisabled}
              />
            )}
          />
        </Form.Item>
        {inventoryItemId === '' || unavailableAtSource ? null : (
          <OperationShareField
            id={`operation-line-${index}-share`}
            primitive={primitive}
            itemShares={itemShares}
            unit={summaryData?.unit ?? ''}
            value={shareField.value}
            onChange={shareField.onChange}
            error={lineErrors?.serviceOperationId?.message}
          />
        )}
      </div>
      <Form.Item
        className={styles.quantity}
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
              placeholder="0"
              suffix={summaryData?.unit}
              {...field}
            />
          )}
        />
      </Form.Item>
      {balanceSides.length > 0 ? (
        <div className={styles.balances}>
          {balanceSides.map((side) => {
            const isSource = side.holder === 'SOURCE';
            return (
              <BalanceChange
                key={side.holder}
                label={side.cellLabel}
                consequence={consequences.find((row) => row.holder === side.holder) ?? null}
                unit={summaryData?.unit ?? ''}
                ready={isSource ? sourcePreviewReady : destinationPreviewReady}
                loading={isSource ? sourcePreviewLoading : destinationPreviewLoading}
              />
            );
          })}
        </div>
      ) : null}
      <div className={styles.remove}>
        <Button
          type="text"
          danger
          aria-label={`Видалити рядок майна ${lineNumber}`}
          icon={<DeleteOutlined aria-hidden="true" />}
          disabled={!canRemove}
          onClick={onRemove}
        />
      </div>
    </div>
  );
}

function BalanceChange({
  label,
  consequence,
  unit,
  ready,
  loading,
}: {
  readonly label: string;
  readonly consequence: PostingConsequence | null;
  readonly unit: string;
  readonly ready: boolean;
  readonly loading: boolean;
}) {
  let value = <Typography.Text type="secondary">—</Typography.Text>;
  if (loading) {
    value = <Typography.Text type="secondary">Розрахунок…</Typography.Text>;
  } else if (ready && consequence !== null && consequence.requestedMilli > 0) {
    value = (
      <>
        <Typography.Text type="secondary">
          {formatQuantity(consequence.availableMilli, unit)}
        </Typography.Text>
        <ArrowRightOutlined aria-label="стане" style={{ fontSize: 11 }} />
        <Typography.Text strong type={consequence.isNegative ? 'danger' : undefined}>
          {formatQuantity(consequence.afterMilli, unit)}
        </Typography.Text>
      </>
    );
  }

  return (
    <div className={styles.balance}>
      <span className={styles.balanceLabel}>{label}</span>
      {value}
    </div>
  );
}
