import { Alert, Button, Descriptions, Flex, Modal, Typography } from 'antd';
import type { MergeReceiptDto } from '../../../../shared/data-merge/contract';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { MERGE_DELETIONS_NOTE } from '../../model/merge-copy';

type MergeResultModalProps = {
  readonly receipt: MergeReceiptDto;
  readonly onClose: () => void;
};

function balancesText(balances: MergeReceiptDto['balances']): string {
  if (balances === null) return 'Не змінювалися: нічого не застосовано';
  const operations = formatUkrainianCount(balances.operationCount, {
    one: 'операція',
    few: 'операції',
    many: 'операцій',
    other: 'операції',
  });
  const rows = formatUkrainianCount(balances.balanceCount, {
    one: 'залишок',
    few: 'залишки',
    many: 'залишків',
    other: 'залишку',
  });
  return `Перебудовано з журналу: ${operations}, ${rows}`;
}

/** What the merge did, in counts of whole records; closing it returns the screen to its start. */
export function MergeResultModal({ receipt, onClose }: MergeResultModalProps) {
  return (
    <Modal
      open
      title="Обʼєднання завершено"
      onCancel={onClose}
      footer={
        <Button type="primary" onClick={onClose}>
          Закрити
        </Button>
      }
    >
      <Flex vertical gap="middle">
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Додано записів">{receipt.added}</Descriptions.Item>
          <Descriptions.Item label="Замінено за вибором">{receipt.replaced}</Descriptions.Item>
          <Descriptions.Item label="Обʼєднано в один запис">{receipt.aliased}</Descriptions.Item>
          <Descriptions.Item label="Без змін">{receipt.identical}</Descriptions.Item>
          <Descriptions.Item label="Залишки">{balancesText(receipt.balances)}</Descriptions.Item>
        </Descriptions>
        {receipt.balances !== null && !receipt.balances.wasConsistent && (
          <Typography.Text type="secondary">
            До перебудови залишки відрізнялися від журналу операцій.
          </Typography.Text>
        )}
        {receipt.warnings.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title="Можливі дублі документів"
            description={`Знайдено груп документів з однаковим типом, номером і датою: ${receipt.warnings.length}. Перевірте їх у розділі «Документи».`}
          />
        )}
        <Typography.Text type="secondary">{MERGE_DELETIONS_NOTE}</Typography.Text>
      </Flex>
    </Modal>
  );
}
