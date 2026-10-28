import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Flex, Form, Input, Tooltip, Typography } from 'antd';
import { type Ref, useImperativeHandle, useRef } from 'react';
import {
  type FieldErrors,
  useController,
  useFieldArray,
  useFormContext,
  useWatch,
} from 'react-hook-form';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { formFieldFor } from '../../../../renderer/lib/components';
import { formatQuantity, formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import { LongList, type LongListHandle } from '../../../../renderer/lib/long-list';
import { InventoryItemSelect } from '../../../inventory';
import { lineShares, type PreviewSide } from '../../model/balance-preview';
import { firstLineErrorTarget, operationLineElementId } from '../../model/line-error-target';
import { mechanismTexts, type BalanceSide } from '../../model/mechanism-texts';
import { changesServiceState, takesFromSource } from '../../model/mechanism-sides';
import { emptyOperationLine, type OperationFormInput } from '../../model/operation-form-schema';
import type { PostingConsequence } from '../../model/posting-consequences';
import { takenShareValues } from '../../model/share-key';
import {
  useBalancePreview,
  useLineConsequences,
  type BalancePreview,
} from '../../model/useBalancePreview';
import { OperationLineShareSelect } from '../OperationLineShareSelect';
import { AddHolderSharesButton } from './AddHolderSharesButton';
import styles from './OperationLinesFields.module.css';

const Field = formFieldFor<OperationFormInput>();

/** What the form calls after a rejected submit to bring the first invalid line into view. */
export type OperationLinesHandle = {
  revealFirstError(errors: FieldErrors<OperationFormInput>): void;
};

type OperationLinesFieldsProps = {
  readonly primitive: MovementPrimitive | null;
  readonly ref?: Ref<OperationLinesHandle>;
};

// A line is one grid row with a one-line field; the measured height replaces this once rendered.
const ESTIMATED_LINE_HEIGHT = 74;

function gridClassName(balanceSides: readonly BalanceSide[]): string {
  return `${styles.grid} ${balanceSides.length > 0 ? styles.withBalances : ''}`;
}

/**
 * The operation's line rows, added and removed through `useFieldArray`. Reads the surrounding
 * `FormProvider` and owns the form's one balance preview. Above the long-list threshold only the
 * visible rows are mounted; `ref.revealFirstError` scrolls a rejected line into view.
 */
export function OperationLinesFields({ primitive, ref }: OperationLinesFieldsProps) {
  const { control } = useFormContext<OperationFormInput>();
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' });
  const { balanceSides, quantityColumn } = mechanismTexts(primitive);
  // Subscribed here, below the form's own render, so a keystroke in a quantity never reaches it.
  const preview = useBalancePreview(primitive);
  // A boolean, so only the change between «has lines» and «none» re-renders, not a keystroke.
  const hasEnteredLines = useWatch({
    control,
    name: 'lines',
    compute: (lines) => lines.length > 1 || lines.some((line) => line.inventoryItemId !== ''),
  });
  const listRef = useRef<LongListHandle>(null);

  useImperativeHandle(ref, () => ({
    revealFirstError(errors) {
      const target = firstLineErrorTarget(errors);
      if (target !== null) listRef.current?.revealRow(target.index, target.elementId);
    },
  }));

  return (
    <div className={styles.lines}>
      {/* Visual column titles only: every control and value below carries its own accessible name. */}
      <div className={`${gridClassName(balanceSides)} ${styles.header}`} aria-hidden="true">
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
      <LongList
        ref={listRef}
        count={fields.length}
        getRowKey={(index) => fields[index].id}
        estimateRowHeight={ESTIMATED_LINE_HEIGHT}
        renderRow={(index) => (
          <OperationLineRow
            index={index}
            primitive={primitive}
            preview={preview}
            canRemove={fields.length > 1}
            onRemove={() => remove(index)}
          />
        )}
      />
      <Flex className={styles.footer} gap={8}>
        <Button
          type="dashed"
          className={styles.addLine}
          icon={<PlusOutlined aria-hidden="true" />}
          onClick={() => append(emptyOperationLine)}
        >
          Додати майно
        </Button>
        {primitive !== null ? (
          <AddHolderSharesButton primitive={primitive} onAdded={replace} />
        ) : null}
        <Button
          color="orange"
          variant="outlined"
          icon={<DeleteOutlined aria-hidden="true" />}
          disabled={!hasEnteredLines}
          onClick={() => replace([emptyOperationLine])}
        >
          Очистити список
        </Button>
      </Flex>
    </div>
  );
}

type OperationLineRowProps = {
  readonly index: number;
  readonly primitive: MovementPrimitive | null;
  readonly preview: BalancePreview;
  readonly canRemove: boolean;
  readonly onRemove: () => void;
};

// Not exported: tightly coupled to `useFieldArray` above and not reusable outside it.
function OperationLineRow({
  index,
  primitive,
  preview,
  canRemove,
  onRemove,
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
    name: `lines.${index}.servedSince`,
  });
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  // The other lines' choices, without their quantities: `compute` re-renders this row only when an
  // item or share changes anywhere, never on a keystroke in another row's quantity.
  const lineChoices = useWatch({
    control,
    name: 'lines',
    compute: (lines) =>
      lines.map(({ inventoryItemId, servedSince }) => ({
        inventoryItemId,
        servedSince,
      })),
  });

  const inventoryItemId = itemField.value;
  const { balanceSides } = mechanismTexts(primitive);
  const summary = preview.summaries.get(inventoryItemId) ?? null;
  const lineNumber = index + 1;

  return (
    <div
      className={`${gridClassName(balanceSides)} ${styles.row}`}
      role="group"
      aria-label={`Рядок майна ${lineNumber}`}
    >
      <span className={styles.index} aria-hidden="true">
        {lineNumber}
      </span>
      <div className={styles.item}>
        {takesFromSource(primitive) ? (
          <OperationLineShareSelect
            id={operationLineElementId(index, 'inventory')}
            primitive={primitive}
            // Until a place is chosen the line has no holder to take a share from.
            holder={
              sourceLocationId === ''
                ? null
                : { locationId: sourceLocationId, personId: sourcePersonId || null }
            }
            line={{ inventoryItemId, servedSince: shareField.value }}
            itemShares={lineShares(preview.source, inventoryItemId)}
            summary={summary}
            summaryError={preview.summariesError}
            takenValues={takenShareValues(lineChoices, primitive, index)}
            error={itemState.error?.message ?? shareState.error?.message}
            onChange={(next) => {
              itemField.onChange(next.inventoryItemId);
              shareField.onChange(next.servedSince);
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
              id={operationLineElementId(index, 'inventory')}
              label="Майно"
              value={itemField.value}
              selectedItem={summary}
              // The preview owns one summary query for all rows. Forward its Ukrainian failure
              // through the provided-selection source instead of quietly showing a bare id.
              selectedItemError={inventoryItemId === '' ? null : preview.summariesError}
              onChange={(next) => {
                itemField.onChange(next);
                // An incoming line takes no share: it starts from the share in storage.
                shareField.onChange('');
              }}
              onBlur={itemField.onBlur}
              // Only an intake takes a card that has no balance yet; the other mechanisms move
              // existing balance.
              allowCreate={primitive === 'INCOMING'}
            />
          </Form.Item>
        )}
      </div>
      <LineQuantityPreview
        index={index}
        primitive={primitive}
        preview={preview}
        unit={summary?.unit}
      />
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

type LineQuantityPreviewProps = {
  readonly index: number;
  readonly primitive: MovementPrimitive | null;
  readonly preview: BalancePreview;
  readonly unit: string | undefined;
};

// The line's quantity and its «було → стане» cells: the one part of the row that changes on every
// keystroke, kept below the row so typing does not re-render the line's item select.
function LineQuantityPreview({ index, primitive, preview, unit }: LineQuantityPreviewProps) {
  const consequences = useLineConsequences({ index, primitive, preview });
  const texts = mechanismTexts(primitive);
  const { balanceSides } = texts;
  const sourceConsequence = consequences.find((row) => row.holder === 'SOURCE');
  const shortageError =
    preview.source.status === 'ready' && sourceConsequence?.isNegative
      ? 'Недостатньо доступного майна'
      : undefined;

  return (
    <>
      <Field
        name={`lines.${index}.quantity`}
        id={operationLineElementId(index, 'quantity')}
        extraError={shortageError}
        spacing="none"
        className={styles.quantity}
      >
        {(field) => (
          <Input
            id={operationLineElementId(index, 'quantity')}
            aria-label={texts.quantityAriaLabel}
            inputMode="decimal"
            placeholder="0"
            suffix={unit}
            {...field}
          />
        )}
      </Field>
      {balanceSides.length > 0 ? (
        <div className={styles.balances}>
          {balanceSides.map((side) => {
            // A state mechanism previews both of its shares at the one source holder.
            const isSource = side.holder === 'SOURCE' || changesServiceState(primitive);
            return (
              <BalanceCell
                key={side.holder}
                label={side.cellLabel}
                consequence={consequences.find((row) => row.holder === side.holder) ?? null}
                unit={unit ?? ''}
                side={isSource ? preview.source : preview.destination}
              />
            );
          })}
        </div>
      ) : null}
    </>
  );
}

function BalanceCell({
  label,
  consequence,
  unit,
  side,
}: {
  readonly label: string;
  readonly consequence: PostingConsequence | null;
  readonly unit: string;
  readonly side: PreviewSide;
}) {
  let value = <Typography.Text type="secondary">—</Typography.Text>;
  if (side.status === 'loading') {
    value = <Typography.Text type="secondary">…</Typography.Text>;
  } else if (side.status === 'ready' && consequence !== null) {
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
