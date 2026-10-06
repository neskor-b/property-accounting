import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Input, Tooltip, Typography } from 'antd';
import { useEffect } from 'react';
import { useController, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formFieldFor } from '../../../../renderer/lib/components';
import { formatQuantity, formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import {
  formatInventoryItemLabel,
  InventoryItemSelect,
  useInventorySummariesQuery,
} from '../../../inventory';
import { mechanismCopy, type BalanceSide } from '../../model/mechanism-copy';
import { changesServiceState, takesFromSource } from '../../model/mechanism-sides';
import { emptyOperationLine, type OperationFormInput } from '../../model/operation-form-schema';
import type { PostingConsequence } from '../../model/posting-consequences';
import { lineShareLaunch, OperationLineShareSelect, shareValue } from '../OperationLineShareSelect';
import styles from './OperationLinesFields.module.css';

const Field = formFieldFor<OperationFormInput>();

type OperationLinesFieldsProps = {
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
 * Reads the surrounding `FormProvider`.
 */
export function OperationLinesFields({
  primitive,
  consequences,
  sourceShares,
  sourcePreviewReady,
  destinationPreviewReady,
  sourcePreviewLoading,
  destinationPreviewLoading,
  onResolveLabel,
}: OperationLinesFieldsProps) {
  const { control } = useFormContext<OperationFormInput>();
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const lines = useWatch({ control, name: 'lines' });
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const needsSource = takesFromSource(primitive);
  // Рядок, що бере майно в тримача, обирає частку разом із номером; до вибору місця — нічого.
  const sourceHolder =
    needsSource && sourceLocationId !== ''
      ? { locationId: sourceLocationId, personId: sourcePersonId || null }
      : null;
  const lineShareValues = lines.map((line) =>
    line.inventoryItemId === ''
      ? ''
      : shareValue(line.inventoryItemId, lineShareLaunch(primitive, line.serviceOperationId)),
  );
  const inventoryItemIds = lines.map((line) => line.inventoryItemId).filter((id) => id !== '');
  // A summary carries the label and unit that every line needs. This reuses the existing inventory
  // search `ids` filter, so one operation still means one IPC request instead of one per row.
  const inventorySummaries = useInventorySummariesQuery(inventoryItemIds);
  const summariesById = new Map(
    (inventorySummaries.data ?? []).map((summary) => [summary.id, summary]),
  );

  const { balanceSides, quantityColumn } = mechanismCopy(primitive);
  const sharesReady = sourcePreviewReady && !sourcePreviewLoading;

  const gridClassName = `${styles.grid} ${balanceSides.length > 0 ? styles.withBalances : ''}`;

  return (
    <div className={styles.lines}>
      {/* Visual column titles only: every control and value below carries its own accessible name. */}
      <div className={`${gridClassName} ${styles.header}`} aria-hidden="true">
        <span className={styles.index}>№</span>
        <span className={styles.item}>Майно</span>
        <span className={styles.quantity}>{quantityColumn}</span>
        {balanceSides.length > 0 ? (
          <span className={styles.balances}>
            {balanceSides.map((side) => (
              <Tooltip key={side.holder} title="Поточна кількість → після проведення операції">
                <span>{side.columnTitle}</span>
              </Tooltip>
            ))}
          </span>
        ) : null}
      </div>
      {fields.map((field, index) => (
        <OperationLineRow
          key={field.id}
          index={index}
          className={`${gridClassName} ${styles.row}`}
          needsSource={needsSource}
          sourceHolder={sourceHolder}
          takenShareValues={
            new Set(lineShareValues.filter((value, other) => other !== index && value !== ''))
          }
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
        <Button
          type="dashed"
          block
          icon={<PlusOutlined aria-hidden="true" />}
          onClick={() => append(emptyOperationLine)}
        >
          Додати майно
        </Button>
      </div>
    </div>
  );
}

type OperationLineRowProps = {
  readonly needsSource: boolean;
  readonly sourceHolder: { readonly locationId: string; readonly personId: string | null } | null;
  /** Частки, які вже обрали інші рядки: їх не можна взяти вдруге. */
  readonly takenShareValues: ReadonlySet<string>;
  readonly index: number;
  readonly className: string;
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
  needsSource,
  sourceHolder,
  takenShareValues,
  index,
  className,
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
  // The only controllers of the line's item and share: the share select writes both together, and
  // the plain item select resets the share when the item changes.
  const { control } = useFormContext<OperationFormInput>();
  const { field: itemField, fieldState: itemState } = useController({
    control,
    name: `lines.${index}.inventoryItemId`,
  });
  const { field: shareField, fieldState: shareState } = useController({
    control,
    name: `lines.${index}.serviceOperationId`,
  });
  const inventoryItemId = itemField.value;
  const summaryData = inventorySummary;
  const sourceConsequence = consequences.find((row) => row.holder === 'SOURCE');

  // Following an authoritative value that arrives later (docs/rules/renderer.md §8): the summary
  // query resolves after the row already rendered with just an id, and the parent's label map
  // (used by the consequence preview) has no other way to learn this row's display name.
  useEffect(() => {
    if (summaryData) {
      onResolveLabel(inventoryItemId, formatInventoryItemLabel(summaryData));
    }
  }, [summaryData, inventoryItemId, onResolveLabel]);

  const lineNumber = index + 1;
  const shortageError =
    sourcePreviewReady && !sourcePreviewLoading && sourceConsequence?.isNegative
      ? 'Недостатньо доступного майна'
      : undefined;

  return (
    <div className={className} role="group" aria-label={`Рядок майна ${lineNumber}`}>
      <span className={styles.index} aria-hidden="true">
        {lineNumber}
      </span>
      <div className={styles.item}>
        {needsSource ? (
          <OperationLineShareSelect
            id={`operation-line-${index}-inventory`}
            primitive={primitive}
            holder={sourceHolder}
            line={{ inventoryItemId, serviceOperationId: shareField.value }}
            itemShares={itemShares}
            summary={summaryData}
            summaryError={inventorySummaryError}
            takenValues={takenShareValues}
            error={itemState.error?.message ?? shareState.error?.message}
            onChange={(next) => {
              itemField.onChange(next.inventoryItemId);
              shareField.onChange(next.serviceOperationId);
            }}
            onBlur={itemField.onBlur}
          />
        ) : (
          // A plain `Form.Item`, not `FormField`: the row's own `itemField` already binds this
          // name, and a second controller on the same field would unregister it on unmount.
          <Form.Item
            validateStatus={itemState.error ? 'error' : ''}
            help={itemState.error?.message}
            style={{ marginBottom: 0 }}
          >
            <InventoryItemSelect
              id={`operation-line-${index}-inventory`}
              label="Майно"
              value={itemField.value}
              selectedItem={summaryData}
              // The parent owns one summary query for all rows. Forward its Ukrainian failure
              // through the provided-selection source instead of quietly showing a bare id.
              selectedItemError={inventoryItemId === '' ? null : inventorySummaryError}
              onChange={(next) => {
                itemField.onChange(next);
                // Надходження частки не бере: рядок починає з частки на зберіганні.
                shareField.onChange('');
              }}
              onBlur={itemField.onBlur}
            />
          </Form.Item>
        )}
      </div>
      <Field
        name={`lines.${index}.quantity`}
        id={`operation-line-${index}-quantity`}
        extraError={shortageError}
        spacing="none"
        className={styles.quantity}
      >
        {(field) => (
          <Input
            id={`operation-line-${index}-quantity`}
            aria-label={mechanismCopy(primitive).quantityAriaLabel}
            inputMode="decimal"
            placeholder="0"
            suffix={summaryData?.unit}
            {...field}
          />
        )}
      </Field>
      {balanceSides.length > 0 ? (
        <div className={styles.balances}>
          {balanceSides.map((side) => {
            const isSource = side.holder === 'SOURCE' || changesServiceState(primitive);
            return (
              <BalancePreview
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

function BalancePreview({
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
    value = <Typography.Text type="secondary">…</Typography.Text>;
  } else if (ready && consequence !== null) {
    value =
      consequence.requestedMilli > 0 ? (
        <Tooltip title="Поточна кількість → після проведення операції">
          <span className={styles.balancePreview}>
            <Typography.Text type="secondary">
              {formatQuantityNumber(consequence.availableMilli)}
            </Typography.Text>
            <Typography.Text type="secondary" aria-label="після проведення">
              →
            </Typography.Text>
            <Typography.Text
              className={styles.balanceValue}
              type={consequence.isNegative ? 'danger' : undefined}
            >
              {formatQuantity(consequence.afterMilli, unit)}
            </Typography.Text>
          </span>
        </Tooltip>
      ) : (
        <Typography.Text className={styles.balanceValue}>
          {formatQuantity(consequence.availableMilli, unit)}
        </Typography.Text>
      );
  }

  return (
    <div className={styles.balance}>
      <span className={styles.balanceLabel}>{label}</span>
      {value}
    </div>
  );
}
