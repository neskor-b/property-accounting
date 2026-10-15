import { Alert, Button, InputNumber, Popconfirm, Space, Table } from 'antd';
import { useState } from 'react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { maxLabelCopies, maxLabelsPerSheet } from '../../../../shared/labels/contract';
import { InventoryItemsPicker } from '../../../inventory';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

/** The cards to print, each with its copies; the one owner of the form's `cards` array. */
export function LabelCards() {
  const { control } = useFormContext<LabelFormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'cards' });
  const labelCount = useWatch({
    control,
    name: 'cards',
    compute: (cards) => cards.reduce((sum, card) => sum + (card.copies || 0), 0),
  });
  const [isPickerOpen, setPickerOpen] = useState(false);

  function addPicked(picked: readonly InventorySummaryDto[]): void {
    const present = new Set(fields.map((row) => row.inventoryItemId));
    append(
      picked
        .filter((card) => !present.has(card.id))
        .map((card) => ({
          inventoryItemId: card.id,
          inventoryNumber: card.inventoryNumber,
          name: card.name,
          copies: 1,
        })),
    );
    setPickerOpen(false);
  }

  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }}>
        <Space>
          <Button onClick={() => setPickerOpen(true)}>Додати майно</Button>
          <Popconfirm
            title="Прибрати все майно з таблиці?"
            okText="Прибрати все"
            cancelText="Скасувати"
            disabled={fields.length === 0}
            onConfirm={() => remove()}
          >
            <Button disabled={fields.length === 0}>Прибрати все</Button>
          </Popconfirm>
        </Space>
        <span>Етикеток: {labelCount}</span>
      </Space>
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
        pagination={false}
        dataSource={fields}
        locale={{ emptyText: 'Додайте майно, для якого потрібні етикетки' }}
        columns={[
          { title: 'Інвентарний номер', dataIndex: 'inventoryNumber', width: 200 },
          { title: 'Назва', dataIndex: 'name' },
          {
            title: 'Копій',
            width: 140,
            render: (_, row, index) => (
              <Field name={`cards.${index}.copies`} id={`label-copies-${row.id}`} spacing="none">
                {(field) => (
                  <InputNumber
                    id={`label-copies-${row.id}`}
                    aria-label={`Копій для ${row.inventoryNumber}`}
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
            render: (_, row, index) => (
              <Button
                type="link"
                aria-label={`Прибрати ${row.inventoryNumber}`}
                onClick={() => remove(index)}
              >
                Прибрати
              </Button>
            ),
          },
        ]}
      />
      <InventoryItemsPicker
        open={isPickerOpen}
        onCancel={() => setPickerOpen(false)}
        onPick={addPicked}
      />
    </Space>
  );
}
