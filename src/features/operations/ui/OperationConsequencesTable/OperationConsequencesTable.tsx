import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity } from '../../../../renderer/lib/utils';
import type { PostingConsequence } from '../../model/posting-consequences';

type OperationConsequencesTableProps = {
  readonly consequences: readonly PostingConsequence[];
};

const holderLabel: Record<PostingConsequence['holder'], string> = {
  SOURCE: 'Джерело',
  DESTINATION: 'Отримувач',
};

// `PostingConsequence` не несе одиниці виміру (Task 7 не будує label з довідника
// майна), тож числа показуються без суфікса — `formatQuantity` перевикористано
// без одиниці, а не продубльовано форматування кількості.
function formatSignedQuantity(quantityMilli: number): string {
  return formatQuantity(quantityMilli, '').trim();
}

const columns: ColumnsType<PostingConsequence> = [
  { title: 'Майно', dataIndex: 'label' },
  {
    title: 'Тримач',
    render: (_: unknown, row) => holderLabel[row.holder],
  },
  {
    title: 'Доступно',
    render: (_: unknown, row) => formatSignedQuantity(row.availableMilli),
  },
  {
    title: 'Потрібно',
    render: (_: unknown, row) => formatSignedQuantity(row.requestedMilli),
  },
  {
    title: 'Стане',
    render: (_: unknown, row) =>
      row.isNegative ? (
        <Typography.Text type="danger">
          {formatSignedQuantity(row.afterMilli)} — збереження буде відхилено
        </Typography.Text>
      ) : (
        formatSignedQuantity(row.afterMilli)
      ),
  },
];

/**
 * §9: перегляд наслідків збереження до самого збереження. Від'ємне «стане»
 * пояснюється на місці (§8.7) червоним написом, бо саме цей рядок бекенд
 * відхилить.
 */
export function OperationConsequencesTable({ consequences }: OperationConsequencesTableProps) {
  return (
    <>
      <Table
        rowKey="key"
        columns={columns}
        dataSource={[...consequences]}
        pagination={false}
        size="small"
      />
      <Typography.Text type="secondary">
        Залишок показано поточний, без урахування дати операції (§4.6).
      </Typography.Text>
    </>
  );
}
