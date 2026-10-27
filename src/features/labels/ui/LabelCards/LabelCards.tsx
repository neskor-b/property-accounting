import {
  Alert,
  Button,
  Empty,
  Flex,
  InputNumber,
  Popconfirm,
  Space,
  Table,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import {
  labelsPerSheet,
  maxLabelCopies,
  maxLabelsPerSheet,
} from '../../../../shared/labels/contract';
import { InventoryItemsPicker } from '../../../inventory';
import { LabelSectionTitle } from '../LabelSectionTitle';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

/** The cards to print, each with its copies; the one owner of the form's `cards` array. */
export function LabelCards() {
  const { control, getValues } = useFormContext<LabelFormValues>();
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'cards' });
  const labelCount = useWatch({
    control,
    name: 'cards',
    compute: (cards) => cards.reduce((sum, card) => sum + (card.copies || 0), 0),
  });
  const layout = useWatch({ control, name: 'layout' });
  const sheetCount = Math.ceil(labelCount / labelsPerSheet(layout));
  const [isPickerOpen, setPickerOpen] = useState(false);
  // Only the number typed next to «Задати всім»; it reaches the form when the button is pressed.
  const [bulkCopies, setBulkCopies] = useState<number | null>(1);

  // The table pages its rows, and the row index it hands to a cell is relative to the page, while
  // the form's array is not: a cell finds its own place in the array by the row's key.
  const rowIndexById = new Map(fields.map((row, index) => [row.id, index]));
  const rowIndex = (rowId: string): number => rowIndexById.get(rowId) ?? -1;

  function applyCopiesToAll(): void {
    if (bulkCopies === null) return;
    replace(getValues('cards').map((card) => ({ ...card, copies: bulkCopies })));
  }

  function addPicked(picked: readonly InventorySummaryDto[]): void {
    const present = new Set(fields.map((row) => row.inventoryItemId));
    append(
      picked
        .filter((card) => !present.has(card.id))
        .map((card) => ({
          inventoryItemId: card.id,
          nomenclatureNumber: card.nomenclatureNumber,
          name: card.name,
          copies: 1,
        })),
    );
    setPickerOpen(false);
  }

  return (
    <Flex vertical gap="middle">
      <Flex justify="space-between" align="flex-end" gap="middle" wrap="wrap">
        <div>
          <LabelSectionTitle>Що друкувати</LabelSectionTitle>
          <Typography.Text type="secondary">
            Майно, для якого потрібні етикетки, і кількість копій кожної.
          </Typography.Text>
        </div>
        <Space>
          <Popconfirm
            title="Прибрати все майно з таблиці?"
            okText="Прибрати все"
            cancelText="Скасувати"
            disabled={fields.length === 0}
            onConfirm={() => remove()}
          >
            <Button disabled={fields.length === 0}>Прибрати все</Button>
          </Popconfirm>
          <Button onClick={() => setPickerOpen(true)}>Додати майно</Button>
        </Space>
      </Flex>
      {fields.length > 0 ? (
        <Flex align="center" gap="small">
          <Typography.Text>Копій для всього майна:</Typography.Text>
          <InputNumber
            aria-label="Копій для всього майна"
            min={1}
            max={maxLabelCopies}
            precision={0}
            value={bulkCopies}
            onChange={setBulkCopies}
          />
          <Button disabled={bulkCopies === null} onClick={applyCopiesToAll}>
            Задати всім
          </Button>
        </Flex>
      ) : null}
      {labelCount > maxLabelsPerSheet ? (
        <Alert
          type="warning"
          showIcon
          title={`У файлі може бути не більше ${maxLabelsPerSheet} етикеток`}
        />
      ) : null}
      <Table
        rowKey="id"
        size="small"
        pagination={{
          defaultPageSize: 20,
          pageSizeOptions: [10, 20, 50, 100],
          showSizeChanger: true,
          hideOnSinglePage: true,
        }}
        dataSource={fields}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Додайте майно, для якого потрібні етикетки"
            >
              <Button type="primary" onClick={() => setPickerOpen(true)}>
                Додати майно
              </Button>
            </Empty>
          ),
        }}
        columns={[
          { title: 'Номенклатурний номер', dataIndex: 'nomenclatureNumber', width: 200 },
          { title: 'Назва', dataIndex: 'name' },
          {
            title: 'Копій',
            width: 140,
            render: (_, row) => (
              <Field
                name={`cards.${rowIndex(row.id)}.copies`}
                id={`label-copies-${row.id}`}
                spacing="none"
              >
                {(field) => (
                  <InputNumber
                    id={`label-copies-${row.id}`}
                    aria-label={`Копій для ${row.nomenclatureNumber}`}
                    min={1}
                    max={maxLabelCopies}
                    precision={0}
                    value={field.value}
                    onChange={(value) => field.onChange(value ?? 0)}
                    onBlur={field.onBlur}
                  />
                )}
              </Field>
            ),
          },
          {
            title: '',
            width: 110,
            render: (_, row) => (
              <Button
                type="link"
                aria-label={`Прибрати ${row.nomenclatureNumber}`}
                onClick={() => remove(rowIndex(row.id))}
              >
                Прибрати
              </Button>
            ),
          },
        ]}
      />
      <Typography.Text type="secondary" style={{ textAlign: 'right' }}>
        Разом: етикеток — {labelCount}, аркушів — {sheetCount}
      </Typography.Text>
      <InventoryItemsPicker
        open={isPickerOpen}
        onCancel={() => setPickerOpen(false)}
        onPick={addPicked}
      />
    </Flex>
  );
}
