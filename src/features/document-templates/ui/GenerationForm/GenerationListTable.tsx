import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Controller, useFieldArray, type Control } from 'react-hook-form';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type { InventorySummaryDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt, isInventoryKind, personTargets } from '../../model/template-field-kinds';
import { FieldKindButton } from './FieldKindButton';
import { InventoryPickButton } from './InventoryPickButton';
import { PersonPickButton } from './PersonPickButton';
import { TemplateValueInput } from './TemplateValueInput';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly listIndex: number;
  readonly name: string;
  readonly columns: readonly string[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly onPickInventory: (rowIndex: number, item: InventorySummaryDto) => void;
  readonly onPickPerson: (rowIndex: number, fills: readonly { readonly index: number; readonly text: string }[]) => void;
};

const rowForms = { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' } as const;

export function GenerationListTable({ control, listIndex, name, columns, templateId, fieldKinds, fieldCases, onPickInventory, onPickPerson }: Props) {
  const { fields: rows, append, remove, move } = useFieldArray({
    control,
    name: `lists.${listIndex}.rows`,
  });

  const hasInventoryColumn = columns.some((column) => isInventoryKind(fieldKindAt(fieldKinds, { list: name, name: column })));

  const personColumns = personTargets({ names: columns, list: name, fieldKinds, fieldCases });

  const tableColumns: ColumnsType<(typeof rows)[number]> = [
    {
      title: '№',
      key: 'number',
      width: 44,
      align: 'right',
      render: (_value, _row, rowIndex) => <span className={styles.rowNumber}>{rowIndex + 1}</span>,
    },
    ...columns.map((column, columnIndex) => {
      const address = { list: name, name: column };
      const kind = fieldKindAt(fieldKinds, address);
      const grammaticalCase = fieldCaseAt(fieldCases, address);
      return {
        title: (
          <Flex align="center" gap={2}>
            {column}
            <FieldKindButton templateId={templateId} address={address} kind={kind} attributeId={fieldAttributeIdAt(fieldKinds, address)} grammaticalCase={grammaticalCase} />
          </Flex>
        ),
        key: columnIndex,
        render: (_value: unknown, _row: (typeof rows)[number], rowIndex: number) => (
          <Controller
            name={`lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}.value`}
            control={control}
            render={({ field }) => (
              <TemplateValueInput
                kind={kind}
                grammaticalCase={grammaticalCase}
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
      width: 112 + (hasInventoryColumn ? 36 : 0) + (personColumns.length > 0 ? 36 : 0),
      render: (_value, _row, rowIndex) => (
        <Flex gap={2} justify="flex-end">
          {personColumns.length > 0 ? (
            <PersonPickButton
              label={`Вибрати особу для рядка ${rowIndex + 1}`}
              targets={personColumns}
              onPick={(fills) => onPickPerson(rowIndex, fills)}
            />
          ) : null}
          {hasInventoryColumn ? (
            <InventoryPickButton
              label={`Вибрати майно для рядка ${rowIndex + 1}`}
              onPick={(item) => onPickInventory(rowIndex, item)}
            />
          ) : null}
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
      extra={<Typography.Text type="secondary">{formatUkrainianCount(rows.length, rowForms)}</Typography.Text>}
      className={styles.card}
    >
      <Flex vertical gap="small">
        <Table
          rowKey="id"
          size="small"
          columns={tableColumns}
          dataSource={rows}
          pagination={false}
          locale={{ emptyText: 'Рядків ще немає' }}
          scroll={{ x: 'max-content' }}
        />
        <Button
          type="dashed"
          block
          icon={<PlusOutlined aria-hidden="true" />}
          onClick={() => append({ cells: columns.map(() => ({ value: '' })) })}
        >
          Додати рядок
        </Button>
      </Flex>
    </Card>
  );
}
