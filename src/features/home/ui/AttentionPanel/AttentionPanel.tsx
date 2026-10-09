import type { CollapseProps } from 'antd';
import { Badge, Collapse, Flex, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { formatDate } from '../../../../renderer/lib/format-date';
import type {
  HomeDashboardDto,
  HomeDocumentReminderDto,
  HomeOperationReminderDto,
} from '../../../../shared/home/contract';

import styles from './AttentionPanel.module.css';

type Reminder = HomeDocumentReminderDto | HomeOperationReminderDto;

type ReminderGroup = {
  readonly totalCount: number;
  readonly items: readonly Reminder[];
};

type AttentionPanelProps = {
  readonly reminders: HomeDashboardDto['reminders'];
};

function ReminderRow({ item }: { readonly item: Reminder }) {
  const operation = 'operationId' in item;
  return (
    <Flex vertical gap={2}>
      <Link
        to={operation ? '/operations/$operationId' : '/documents/$documentId'}
        params={operation ? { operationId: item.operationId } : { documentId: item.documentId }}
      >
        {operation
          ? `${item.operationTypeName} · ${formatDate(item.operationDate)}`
          : `${item.documentTypeName} · ${item.number ?? 'Без номера'}`}
      </Link>
      <Typography.Text type="secondary">
        {operation ? (item.documentTypeName ?? 'Без документа') : item.statusName}
      </Typography.Text>
    </Flex>
  );
}

function ReminderContent({ group }: { readonly group: ReminderGroup }) {
  if (group.items.length === 0) {
    return <Typography.Text type="secondary">Немає записів</Typography.Text>;
  }

  return (
    <Flex vertical gap="small">
      {group.items.map((item) => (
        <ReminderRow key={'operationId' in item ? item.operationId : item.documentId} item={item} />
      ))}
      {group.totalCount > group.items.length && (
        <Typography.Text type="secondary">
          Показано {group.items.length} із {group.totalCount}
        </Typography.Text>
      )}
    </Flex>
  );
}

/**
 * Collapsible groups of documents and operations that need follow-up, each with
 * its count; shows an all-clear note when every group is empty.
 */
export function AttentionPanel({ reminders }: AttentionPanelProps) {
  const groups: readonly { key: string; title: string; group: ReminderGroup }[] = [
    { key: 'unsigned', title: 'Непідписані документи', group: reminders.unsignedDocuments },
    {
      key: 'unposted',
      title: 'Підписані без проведення',
      group: reminders.signedWithoutPostedOperation,
    },
    { key: 'unfinished', title: 'Без завершального статусу', group: reminders.unfinishedDocuments },
    { key: 'drafts', title: 'Чернетки операцій', group: reminders.draftOperations },
  ];
  const totalAttention = groups.reduce((total, item) => total + item.group.totalCount, 0);

  if (totalAttention === 0) {
    return (
      <div className={styles.allClear}>
        <Badge status="success" />
        <Typography.Text>Усе опрацьовано</Typography.Text>
      </div>
    );
  }

  const items: CollapseProps['items'] = groups.map(({ key, title, group }, index) => ({
    key,
    className: index < groups.length - 1 ? styles.divided : undefined,
    collapsible: group.totalCount === 0 ? 'disabled' : undefined,
    label: (
      <Flex justify="space-between" align="center" gap="small">
        <Typography.Text>{title}</Typography.Text>
        <Badge
          count={group.totalCount}
          showZero
          color={
            group.totalCount > 0 ? 'var(--ant-color-warning)' : 'var(--ant-color-text-quaternary)'
          }
        />
      </Flex>
    ),
    children: <ReminderContent group={group} />,
  }));

  return (
    <Collapse
      bordered={false}
      items={items}
      styles={{
        header: { alignItems: 'center', padding: '15px 16px' },
        body: { padding: '0 16px 16px' },
      }}
    />
  );
}
