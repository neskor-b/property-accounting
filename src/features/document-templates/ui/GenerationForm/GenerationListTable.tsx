import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { Button, Card, Flex, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Controller, useFieldArray, useWatch, type Control } from 'react-hook-form';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type {
  TemplateFieldCaseDto,
  TemplateFieldKindDto,
  TemplateFieldRoleDto,
} from '../../../../shared/document-templates/contract';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { InventoryItemsPicker } from '../../../inventory';
import {
  emptyCell,
  isBlankRow,
  type GenerationFormValues,
  type GenerationRow,
} from '../../model/generation-form-schema';
import {
  fieldAttributeIdAt,
  fieldCaseAt,
  fieldKindAt,
  inventoryValue,
  isInventoryKind,
} from '../../model/template-field-kinds';
import { fillSlotKeyOf, type FillSlot } from '../../model/template-roles';
import { FieldCaseButton } from './FieldCaseButton';
import { RolePicker } from './RolePicker';
import { TemplateValueInput } from './TemplateValueInput';
import type { FieldInflection, RoleSubject } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly listIndex: number;
  readonly name: string;
  readonly columns: readonly string[];
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  // The person roles of this list, and its inventory card when it has inventory columns.
  readonly slots: readonly FillSlot[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly onApplyCase: (columnIndex: number, column: FieldInflection) => Promise<void>;
  readonly onPickSlot: (input: {
    readonly rowIndex: number;
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
  }) => void;
};

const rowForms = { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' } as const;

export function GenerationListTable({
  control,
  listIndex,
  name,
  columns,
  fieldKinds,
  fieldCases,
  slots,
  fieldRoles,
  onApplyCase,
  onPickSlot,
}: Props) {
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

  // A list with inventory columns takes rows straight from inventory cards.
  const itemsSlot = slots.find((slot) => slot.kind === 'INVENTORY') ?? null;

  const columnsOfSlot = (slotKey: string) =>
    columns.filter(
      (column) => fillSlotKeyOf({ fieldRoles, fieldKinds, list: name, name: column }) === slotKey,
    );

  function rowFromItem(slot: FillSlot, item: InventorySummaryDto): GenerationRow {
    return {
      cells: columns.map((column) => {
        const kind = fieldKindAt(fieldKinds, { list: name, name: column });
        if (!isInventoryKind(kind)) return emptyCell();
        const value = inventoryValue(item, kind);
        return {
          value,
          source: { base: value, result: value, gender: null },
          fromOperation: false,
        };
      }),
      rolePicks: { [slot.key]: item.id },
      fromOperation: false,
    };
  }

  function addItems(items: readonly InventorySummaryDto[]): void {
    setPickingItems(false);
    if (itemsSlot === null) return;
    const existing = currentRows ?? [];
    let kept = existing.length;
    while (kept > 0 && isBlankRow(existing[kept - 1])) kept -= 1;
    replace([...existing.slice(0, kept), ...items.map((item) => rowFromItem(itemsSlot, item))]);
  }

  const tableColumns: ColumnsType<(typeof rows)[number]> = [
    {
      title: '№',
      key: 'number',
      width: 44,
      align: 'right',
      render: (_value, _row, rowIndex) => <span className={styles.rowNumber}>{rowIndex + 1}</span>,
    },
    ...slots.map((slot) => ({
      title: slot.name,
      key: `slot-${slot.key}`,
      width: 320,
      render: (_value: unknown, _row: (typeof rows)[number], rowIndex: number) => (
        <Controller
          name={`lists.${listIndex}.rows.${rowIndex}.rolePicks.${slot.key}`}
          control={control}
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
      const kind = fieldKindAt(fieldKinds, address);
      const grammaticalCase = fieldCaseAt(fieldCases, address);
      const attributeId = fieldAttributeIdAt(fieldKinds, address);
      const inflection: FieldInflection = { kind, attributeId, grammaticalCase };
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
              onClick={() => move(rowIndex, rowIndex - 1)}
            />
          </Tooltip>
          <Tooltip title="Нижче">
            <Button
              type="text"
              size="small"
              icon={<ArrowDownOutlined aria-hidden="true" />}
              aria-label={`Перемістити рядок ${rowIndex + 1} нижче`}
              disabled={rowIndex === rows.length - 1}
              onClick={() => move(rowIndex, rowIndex + 1)}
            />
          </Tooltip>
          <Tooltip title="Прибрати">
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined aria-hidden="true" />}
              aria-label={`Прибрати рядок ${rowIndex + 1}`}
              onClick={() => remove(rowIndex)}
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
        <Table
          rowKey="id"
          size="small"
          columns={tableColumns}
          dataSource={rows}
          pagination={false}
          tableLayout="fixed"
          locale={{ emptyText: 'Рядків ще немає' }}
          scroll={{
            x: tableColumns.reduce((width, column) => width + Number(column.width ?? 220), 0),
          }}
        />
        <Flex gap="small">
          <Button
            type="dashed"
            block
            icon={<PlusOutlined aria-hidden="true" />}
            onClick={() =>
              append({ cells: columns.map(() => emptyCell()), rolePicks: {}, fromOperation: false })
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
      />
    </Card>
  );
}
