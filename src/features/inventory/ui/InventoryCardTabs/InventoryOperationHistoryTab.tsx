import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  EditOutlined,
  FileTextOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Collapse, Empty, Flex, Space, Tag, Timeline, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import dayjs from 'dayjs';
import type {
  InventoryCardDto,
  InventoryOperationDto,
} from '../../../../shared/inventory/contract';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import styles from './InventoryCardTabs.module.css';
import { formatDate, formatDateTime } from '../../../../renderer/lib/format-date';

type InventoryOperationHistoryTabProps = {
  readonly operations: InventoryCardDto['operationHistory'];
  readonly unit: string;
};

const monthFormat = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' });

function holderLabel(location: string | null, person: string | null): string {
  if (location === null && person === null) return 'Не зазначено';
  return [location, person].filter((value) => value !== null).join(' · ');
}

function movementLabel(operation: InventoryOperationDto): string {
  const source = holderLabel(operation.sourceLocationName, operation.sourcePersonName);
  const destination = holderLabel(
    operation.destinationLocationName,
    operation.destinationPersonName,
  );
  if (operation.primitive === 'COMMISSION')
    return `${source} · На зберіганні → в експлуатації з ${formatDate(operation.operationDate)}`;
  if (operation.primitive === 'DECOMMISSION')
    return `${source} · В експлуатації${operation.sourceServedSince ? ` з ${formatDate(operation.sourceServedSince)}` : ''} → на зберіганні`;
  if (operation.primitive === 'INCOMING') return `Надходження до ${destination}`;
  if (operation.primitive === 'OUTGOING') return `Вибуття з ${source}`;
  return `${source} → ${destination}`;
}

function movementIcon(operation: InventoryOperationDto) {
  if (operation.primitive === 'INCOMING') return <ArrowDownOutlined aria-hidden="true" />;
  if (operation.primitive === 'OUTGOING') return <ArrowUpOutlined aria-hidden="true" />;
  return <SwapOutlined aria-hidden="true" />;
}

function monthKey(date: string): string {
  return date.slice(0, 7);
}

function monthLabel(date: string): string {
  const label = monthFormat.format(dayjs(date).toDate());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function InventoryOperationHistoryTab({
  operations,
  unit,
}: InventoryOperationHistoryTabProps) {
  if (operations.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Історія операцій відсутня" />;
  }

  const groupedOperations = operations.reduce<
    Array<{
      readonly key: string;
      readonly label: string;
      readonly operations: InventoryOperationDto[];
    }>
  >((groups, operation) => {
    const key = monthKey(operation.operationDate);
    const current = groups.at(-1);
    if (current?.key === key) {
      current.operations.push(operation);
      return groups;
    }
    groups.push({ key, label: monthLabel(operation.operationDate), operations: [operation] });
    return groups;
  }, []);

  return (
    <div className={styles.tabPanel}>
      <Typography.Text type="secondary" className={styles.tabSummary}>
        {formatUkrainianCount(operations.length, {
          one: 'операція',
          few: 'операції',
          many: 'операцій',
          other: 'операції',
        })}{' '}
        · найновіші події показано першими
      </Typography.Text>

      <Collapse
        defaultActiveKey={groupedOperations.length === 1 ? [groupedOperations[0].key] : []}
        items={groupedOperations.map((group) => ({
          key: group.key,
          label: group.label,
          extra: (
            <Typography.Text type="secondary">
              {formatUkrainianCount(group.operations.length, {
                one: 'операція',
                few: 'операції',
                many: 'операцій',
                other: 'операції',
              })}
            </Typography.Text>
          ),
          children: (
            <Timeline
              className={styles.operationTimeline}
              items={group.operations.map((operation) => ({
                dot: <span className={styles.operationDot}>{movementIcon(operation)}</span>,
                children: (
                  <article className={styles.operationEvent}>
                    <Flex justify="space-between" align="flex-start" gap="small" wrap>
                      <div>
                        <Link
                          to="/operations/$operationId"
                          params={{ operationId: operation.id }}
                          className={styles.entityLink}
                        >
                          {operation.operationTypeName}
                        </Link>
                        <Typography.Text type="secondary" className={styles.operationDate}>
                          {formatDate(operation.operationDate)}
                        </Typography.Text>
                      </div>
                      <Space size="small" wrap>
                        <Typography.Text strong>
                          {formatQuantity(operation.quantityMilli, unit)}
                        </Typography.Text>
                        {operation.state === 'POSTED' ? (
                          <Tag color="green" aria-label="Операцію проведено">
                            Проведено
                          </Tag>
                        ) : (
                          <Tag color="orange" aria-label="Чернетка операції">
                            Чернетка
                          </Tag>
                        )}
                      </Space>
                    </Flex>

                    <Typography.Text className={styles.movementRoute}>
                      {movementLabel(operation)}
                    </Typography.Text>

                    <Space size="middle" wrap className={styles.operationMeta}>
                      {operation.basisDocuments[0] === undefined ? (
                        <Typography.Text type="secondary">
                          <FileTextOutlined aria-hidden="true" /> Без документа-підстави
                        </Typography.Text>
                      ) : (
                        <Link
                          to="/documents/$documentId"
                          params={{ documentId: operation.basisDocuments[0].documentId }}
                        >
                          <FileTextOutlined aria-hidden="true" />{' '}
                          {operation.basisDocuments[0].documentTypeName}{' '}
                          {operation.basisDocuments[0].number ?? 'без номера'}
                        </Link>
                      )}
                      {operation.editedAt ? (
                        <Typography.Text type="secondary">
                          <EditOutlined aria-hidden="true" /> Редаговано{' '}
                          {formatDateTime(operation.editedAt)}
                        </Typography.Text>
                      ) : null}
                    </Space>

                    {operation.note ? (
                      <Typography.Paragraph
                        type="secondary"
                        className={styles.operationNote}
                        ellipsis={{ rows: 2, expandable: true, symbol: 'Показати повністю' }}
                      >
                        {operation.note}
                      </Typography.Paragraph>
                    ) : null}
                  </article>
                ),
              }))}
            />
          ),
        }))}
      />
    </div>
  );
}
