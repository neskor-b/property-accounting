import { Alert, Modal, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity } from '../../../../renderer/lib/utils';
import type { BalanceConsequence } from '../../model/deletion-consequences';

type DeletePostedOperationModalProps = {
  readonly consequences: readonly BalanceConsequence[];
  readonly open: boolean;
  readonly confirming: boolean;
  readonly failureMessage: string | null;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

const columns: ColumnsType<BalanceConsequence> = [
  { title: 'Інвентарний номер', dataIndex: 'inventoryNumber' },
  { title: 'Де', dataIndex: 'holderName' },
  {
    title: 'Поточний залишок',
    render: (_: unknown, row) => formatQuantity(row.currentMilli, row.unit),
  },
  {
    title: 'Після видалення',
    render: (_: unknown, row) => (
      <Typography.Text type={row.afterMilli < 0 ? 'danger' : undefined}>
        {formatQuantity(row.afterMilli, row.unit)}
      </Typography.Text>
    ),
  },
];

/**
 * §7.3: небезпечна дія з показом наслідків і повторним підтвердженням. Числа
 * залишок після видалення обчислює `deletionConsequences`; від'ємне значення показується
 * червоним, бо саме воно пояснює наперед відмову, яку поверне бекенд.
 */
export function DeletePostedOperationModal({
  consequences,
  open,
  confirming,
  failureMessage,
  onConfirm,
  onCancel,
}: DeletePostedOperationModalProps) {
  return (
    <Modal
      open={open}
      title="Видалити проведену операцію?"
      okText="Видалити назавжди"
      okButtonProps={{ danger: true, loading: confirming }}
      cancelText="Скасувати"
      cancelButtonProps={{ disabled: confirming }}
      closable={!confirming}
      keyboard={!confirming}
      mask={{ closable: !confirming }}
      onOk={onConfirm}
      onCancel={onCancel}
      width={720}
    >
      <Typography.Paragraph>
        Операція зникне з журналу, а її вплив на залишки буде прибрано. Сторно-запису
        не створюється, і дію не можна скасувати.
      </Typography.Paragraph>
      <Table
        rowKey="key"
        columns={columns}
        dataSource={[...consequences]}
        pagination={false}
        size="small"
      />
      {failureMessage ? (
        <Alert type="error" showIcon title={failureMessage} style={{ marginTop: 16 }} />
      ) : null}
    </Modal>
  );
}
