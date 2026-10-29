import { ComputedValue, ComputationSourceError } from './ComputedValue';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { Button, Card, Flex, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type { TemplateFormDto } from '../../../../shared/document-templates/contract';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { InventoryItemsPicker, type InventoryItemsPick } from '../../../inventory';
import {
  emptyCell,
  emptyRolePicks,
  listCellPath,
  isBlankRow,
  type GenerationFormValues,
  type GenerationRow,
} from '../../model/generation-form-schema';
import { operationRowsNotice, type TemplateSettings } from '../../model/operation-autofill';
import {
  fieldAttributeIdAt,
  fieldInflectionAt,
  fieldKindAt,
  inventoryValue,
  isInventoryKind,
} from '../../model/template-field-kinds';
import { fillSlotKeyOf, fillSlots, type FillSlot } from '../../model/template-roles';
import { FieldCaseButton } from './FieldCaseButton';
import { OperationValueTag } from './OperationValueTag';
import { RolePicker } from './RolePicker';
import { TemplateValueInput } from './TemplateValueInput';
import type { FieldInflection, RoleSubject } from './useGenerationInflection';
import styles from './GenerationForm.module.css';
import { longTableProps } from '../../../../renderer/lib/long-list';

type Props = {
  readonly listIndex: number;
  readonly list: TemplateFormDto['lists'][number];
  readonly settings: TemplateSettings;
  readonly onBeforeRowsChange: () => void;
  readonly onApplyCase: (columnIndex: number, column: FieldInflection) => Promise<void>;
  readonly onPickSlot: (input: {
    readonly rowIndex: number;
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
  }) => void;
};

const manualRowText = 'Рядок з ручними правками, не з поточної операції';

const rowForms = { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' } as const;

export function GenerationListTable({
  listIndex,
  list,
  settings,
  onApplyCase,
  onPickSlot,
  onBeforeRowsChange,
}: Props) {
  const { name, columns } = list;
  const { roles, fieldKinds, fieldRoles } = settings;
  const { control, getValues } = useFormContext<GenerationFormValues>();
  // The person roles of this list, and its inventory card when it has inventory columns.
  const slots = fillSlots({ roles, fieldRoles, fieldKinds, list: name, fields: columns });
  const {
    fields: rows,
    append,
    remove,
    move,
    replace,
  } = useFieldArray({
    control,
    name: `lists.${listIndex}.rows`,
  });
  const currentRows = useWatch({ control, name: `lists.${listIndex}.rows` });
  const [pickingItems, setPickingItems] = useState(false);
  const kinds = columns.map((column) => fieldKindAt(fieldKinds, { list: name, name: column }));
  const notice = operationRowsNotice({ columns, kinds, rows: currentRows ?? [] });
  // While the list holds rows of the current source, a row kept with hand edits is marked apart.
  const keptRow = (rowIndex: number): boolean => {
    const row = currentRows?.[rowIndex];
    return (
      notice.count !== null &&
      row !== undefined &&
      !row.fromOperation &&
      row.cells.some((cell) => cell.value.trim() !== '')
    );
  };

  // A list with inventory columns takes rows straight from inventory cards.
  const itemsSlot = slots.find((slot) => slot.kind === 'INVENTORY') ?? null;

  const columnsOfSlot = (slotKey: string) =>
    columns.filter(
      (column) => fillSlotKeyOf({ fieldRoles, fieldKinds, list: name, name: column }) === slotKey,
    );

  function rowFromItem(input: {
    slot: FillSlot;
    item: InventorySummaryDto;
    quantityMilli: number | null;
  }): GenerationRow {
    const { slot, item, quantityMilli } = input;
    const textCell = (value: string) => ({
      value,
      source: { base: value, result: value, gender: null },
      fromOperation: false,
    });
    return {
      cells: columns.map((column) => {
        const kind = fieldKindAt(fieldKinds, { list: name, name: column });
        if (kind === 'OPERATION_QUANTITY') {
          return quantityMilli === null
            ? emptyCell()
            : textCell(formatQuantityNumber(quantityMilli));
        }
        if (!isInventoryKind(kind)) return emptyCell();
        // A card alone names no share: its service start and term stay empty until a share is picked.
        return textCell(inventoryValue({ item, service: null }, kind));
      }),
      rolePicks: {
        ...emptyRolePicks(slots.map((candidate) => candidate.key)),
        // A card of «Додати кілька» names no share, so a share slot waits for the user's choice.
        [slot.key]: slot.kind === 'INVENTORY' && slot.selection === 'SHARE' ? '' : item.id,
      },
      fromOperation: false,
    };
  }

  function addItems(items: readonly InventorySummaryDto[], pick: InventoryItemsPick): void {
    setPickingItems(false);
    if (itemsSlot === null) return;
    onBeforeRowsChange();
    const existing = getValues(`lists.${listIndex}.rows`);
    let kept = existing.length;
    while (kept > 0 && isBlankRow(existing[kept - 1])) kept -= 1;
    replace([
      ...existing.slice(0, kept),
      ...items.map((item) =>
        rowFromItem({
          slot: itemsSlot,
          item,
          quantityMilli: pick.fillsHolderQuantity ? item.holderQuantityMilli : null,
        }),
      ),
    ]);
  }

  const tableColumns: ColumnsType<(typeof rows)[number]> = [
    {
      title: '№',
      key: 'number',
      width: 60,
      align: 'right',
      render: (_value, _row, rowIndex) => (
        <span className={styles.rowNumber}>
          {keptRow(rowIndex) ? (
            <Tooltip title={manualRowText} trigger={['hover', 'focus']}>
              <span
                className={styles.originMark}
                role="img"
                aria-label={manualRowText}
                tabIndex={0}
              >
                <EditOutlined aria-hidden="true" />
              </span>
            </Tooltip>
          ) : null}
          {rowIndex + 1}
        </span>
      ),
    },
    ...slots.map((slot) => ({
      title: slot.name,
      key: `slot-${slot.key}`,
      width: 320,
      render: (_value: unknown, _row: (typeof rows)[number], rowIndex: number) => (
        <Controller
          name={`lists.${listIndex}.rows.${rowIndex}.rolePicks.${slot.key}`}
          control={control}
          defaultValue=""
          render={({ field }) => (
            <RolePicker
              ariaLabel={`${name}, рядок ${rowIndex + 1}, «${slot.name}»`}
              slot={slot}
              attributeIds={columnsOfSlot(slot.key).flatMap(
                (column) => fieldAttributeIdAt(fieldKinds, { list: name, name: column }) ?? [],
              )}
              value={field.value ?? null}
              onClear={() => field.onChange('')}
              onPick={({ subject, subjectId }) =>
                onPickSlot({ rowIndex, slot, subject, subjectId })
              }
            />
          )}
        />
      ),
    })),
    ...columns.map((column, columnIndex) => {
      const address = { list: name, name: column };
      const inflection = fieldInflectionAt(settings, address);
      const { kind } = inflection;
      return {
        title: (
          <Flex align="center" gap={2}>
            {column}
            {kind === 'TEXT' ? (
              <FieldCaseButton
                fieldName={column}
                onApply={(next) =>
                  onApplyCase(columnIndex, { ...inflection, grammaticalCase: next })
                }
              />
            ) : null}
          </Flex>
        ),
        key: columnIndex,
        width:
          kind === 'INVENTORY_NAME'
            ? 300
            : kind === 'INVENTORY_UNIT'
              ? 100
              : kind === 'INVENTORY_PRICE'
                ? 140
                : 180,
        render: (_value: unknown, _row: (typeof rows)[number], rowIndex: number) => (
          <div className={styles.markedCell}>
            <div className={styles.cellInput}>
              {kind === 'COMPUTED' ? (
                <ComputedValue
                  address={address}
                  rowIndex={rowIndex}
                  ariaLabel={`${name}, рядок ${rowIndex + 1}, ${column}`}
                />
              ) : (
                <Controller
                  name={`lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}.value`}
                  control={control}
                  render={({ field }) => (
                    <TemplateValueInput
                      kind={kind}
                      variant="filled"
                      ariaLabel={`${name}, рядок ${rowIndex + 1}, ${column}`}
                      field={field}
                    />
                  )}
                />
              )}
              <ComputationSourceError address={address} rowIndex={rowIndex} />
            </div>
            <OperationValueTag
              path={listCellPath(listIndex, rowIndex, columnIndex)}
              variant="mark"
            />
          </div>
        ),
      };
    }),
    {
      key: 'actions',
      fixed: 'right',
      width: 112,
      render: (_value, _row, rowIndex) => (
        <Flex gap={2} justify="flex-end">
          <Tooltip title="Вище">
            <Button
              type="text"
              size="small"
              icon={<ArrowUpOutlined aria-hidden="true" />}
              aria-label={`Перемістити рядок ${rowIndex + 1} вище`}
              disabled={rowIndex === 0}
              onClick={() => {
                onBeforeRowsChange();
                move(rowIndex, rowIndex - 1);
              }}
            />
          </Tooltip>
          <Tooltip title="Нижче">
            <Button
              type="text"
              size="small"
              icon={<ArrowDownOutlined aria-hidden="true" />}
              aria-label={`Перемістити рядок ${rowIndex + 1} нижче`}
              disabled={rowIndex === rows.length - 1}
              onClick={() => {
                onBeforeRowsChange();
                move(rowIndex, rowIndex + 1);
              }}
            />
          </Tooltip>
          <Tooltip title="Прибрати">
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined aria-hidden="true" />}
              aria-label={`Прибрати рядок ${rowIndex + 1}`}
              onClick={() => {
                onBeforeRowsChange();
                remove(rowIndex);
              }}
            />
          </Tooltip>
        </Flex>
      ),
    },
  ];

  return (
    <Card
      size="small"
      title={name}
      extra={
        <Typography.Text type="secondary">
          {formatUkrainianCount(rows.length, rowForms)}
        </Typography.Text>
      }
      className={styles.card}
    >
      <Flex vertical gap="small">
        {notice.count !== null ? (
          <Typography.Text type="secondary">{notice.count}</Typography.Text>
        ) : null}
        <Table
          rowKey="id"
          size="small"
          columns={tableColumns}
          dataSource={rows}
          pagination={false}
          tableLayout="fixed"
          locale={{ emptyText: 'Рядків ще немає' }}
          {...longTableProps({
            rowCount: rows.length,
            scrollX: tableColumns.reduce((width, column) => width + Number(column.width ?? 220), 0),
          })}
        />
        {notice.gaps.map((gap) => (
          <Typography.Text key={gap} type="warning">
            {gap}
          </Typography.Text>
        ))}
        <Flex gap="small">
          <Button
            type="dashed"
            block
            icon={<PlusOutlined aria-hidden="true" />}
            onClick={() =>
              append({
                cells: columns.map(() => emptyCell()),
                rolePicks: emptyRolePicks(slots.map((slot) => slot.key)),
                fromOperation: false,
              })
            }
          >
            Додати рядок
          </Button>
          {itemsSlot !== null ? (
            <Button
              type="dashed"
              block
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => setPickingItems(true)}
            >
              Додати кілька
            </Button>
          ) : null}
        </Flex>
      </Flex>
      <InventoryItemsPicker
        open={pickingItems}
        onCancel={() => setPickingItems(false)}
        onPick={addItems}
        offersHolderQuantity
      />
    </Card>
  );
}
