import { Button, Flex, Input, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Controller, useFieldArray, type Control } from 'react-hook-form';
import type { GenerationFormValues } from '../../model/generation-form-schema';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly listIndex: number;
  readonly name: string;
  readonly columns: readonly string[];
};

export function GenerationListTable({ control, listIndex, name, columns }: Props) {
  const { fields: rows, append, remove, move } = useFieldArray({
    control,
    name: `lists.${listIndex}.rows`,
  });

  const tableColumns: ColumnsType<(typeof rows)[number]> = [
    ...columns.map((column, columnIndex) => ({
      title: column,
      key: columnIndex,
      render: (_value: unknown, _row: (typeof rows)[number], rowIndex: number) => (
        <Controller
          name={`lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}.value`}
          control={control}
          render={({ field }) => <Input {...field} aria-label={`${name}, рядок ${rowIndex + 1}, ${column}`} />}
        />
      ),
    })),
    {
      title: 'Дії',
      key: 'actions',
      render: (_value, _row, rowIndex) => (
        <Flex gap="small" wrap>
          <Button type="link" disabled={rowIndex === 0} onClick={() => move(rowIndex, rowIndex - 1)}>
            Вгору
          </Button>
          <Button type="link" disabled={rowIndex === rows.length - 1} onClick={() => move(rowIndex, rowIndex + 1)}>
            Вниз
          </Button>
          <Button type="link" danger onClick={() => remove(rowIndex)}>
            Прибрати
          </Button>
        </Flex>
      ),
    },
  ];

  return (
    <Flex vertical gap="small">
      <Table
        rowKey="id"
        columns={tableColumns}
        dataSource={rows}
        pagination={false}
        locale={{ emptyText: 'Рядків немає' }}
        scroll={{ x: 'max-content' }}
      />
      <Button onClick={() => append({ cells: columns.map(() => ({ value: '' })) })}>
        Додати рядок
      </Button>
    </Flex>
  );
}
