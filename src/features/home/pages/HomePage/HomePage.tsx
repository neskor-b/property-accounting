import type { CollapseProps, MenuProps } from 'antd';
import {
  App as AntdApp,
  Alert,
  Badge,
  Button,
  Collapse,
  Dropdown,
  Empty,
  Flex,
  Statistic,
  Table,
  Typography,
} from 'antd';
import { DownOutlined, PlusOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { AlertState, Page } from '../../../../renderer/lib/components';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import type {
  HomeDashboardDto,
  HomeDocumentReminderDto,
  HomeOperationReminderDto,
  HomeQuickActionDto,
} from '../../../../shared/contracts';
import { useHomeDashboardQuery } from '../../api/home-api';
import { HomeDashboardSkeleton } from '../../ui/HomeDashboardSkeleton';
import { SetupChecklist } from '../../ui/SetupChecklist';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { formatHomeSharePercent, getHomeSharePercent } from '../../model/home-share';
import {
  filterDistributionRowsWithProperty,
  isDistributionParentRow,
} from '../../model/distribution-row';
import styles from './HomePage.module.css';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { formatDate } from '../../../../renderer/lib/format-date';

type DistributionRow = HomeDashboardDto['valueByLocation'][number]['children'][number] & {
  readonly children?: readonly DistributionRow[];
};

type ReminderGroup = {
  readonly totalCount: number;
  readonly items: readonly (HomeDocumentReminderDto | HomeOperationReminderDto)[];
};

const primitiveLabels: Readonly<Record<HomeQuickActionDto['primitive'], string>> = {
  INCOMING: 'Надходження',
  TRANSFER: 'Переміщення',
  OUTGOING: 'Вибуття',
  COMMISSION: 'Введення в експлуатацію',
  DECOMMISSION: 'Повернення на зберігання',
};

function distributionTable(items: HomeDashboardDto['valueByLocation'], total: number) {
  return (
    <Table
      className={styles.distributionTable}
      size="small"
      pagination={false}
      rowKey={(item) =>
        `${'children' in item ? 'location' : 'person'}:${item.referenceId ?? 'unassigned'}`
      }
      dataSource={[...items] as DistributionRow[]}
      rowClassName={(item) => (isDistributionParentRow(item) ? styles.parentDistributionRow : '')}
      columns={[
        {
          title: 'Місце / відповідальна особа',
          align: 'left' as const,
          dataIndex: 'name',
          render: (name: string, item: DistributionRow) => {
            if (item.referenceId === null) return name;
            return 'children' in item ? (
              <Link to="/inventory" search={{ query: '', locationId: item.referenceId }}>
                {name}
              </Link>
            ) : (
              <Link to="/inventory" search={{ query: '', personId: item.referenceId }}>
                {name}
              </Link>
            );
          },
        },
        { title: 'Позицій', align: 'center' as const, dataIndex: 'positionCount', width: 100 },
        {
          title: 'Вартість',
          align: 'center' as const,
          width: 160,
          render: (_: unknown, item: DistributionRow) => formatHryvnia(item.valueMinor),
        },
        {
          title: 'Частка',
          align: 'center' as const,
          width: 210,
          render: (_: unknown, item: DistributionRow) => {
            const percent = getHomeSharePercent(item.valueMinor, total);
            return (
              <div className={styles.shareCell}>
                <div className={styles.shareTrack} aria-hidden="true">
                  <span className={styles.shareFill} style={{ width: `${percent}%` }} />
                </div>
                <Typography.Text className={styles.shareLabel}>
                  {formatHomeSharePercent(item.valueMinor, total)}
                </Typography.Text>
              </div>
            );
          },
        },
      ]}
      expandable={{
        defaultExpandAllRows: false,
        rowExpandable: (item) => (item.children?.length ?? 0) > 0,
      }}
      childrenColumnName="children"
      locale={{
        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Залишків ще немає" />,
      }}
    />
  );
}

function reminderRow(item: HomeDocumentReminderDto | HomeOperationReminderDto) {
  const operation = 'operationId' in item;
  return (
    <Flex key={operation ? item.operationId : item.documentId} vertical gap={2}>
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

function reminderContent(group: ReminderGroup) {
  if (group.items.length === 0) {
    return <Typography.Text type="secondary">Немає записів</Typography.Text>;
  }

  return (
    <Flex vertical gap="small">
      {group.items.map(reminderRow)}
      {group.totalCount > group.items.length && (
        <Typography.Text type="secondary">
          Показано {group.items.length} із {group.totalCount}
        </Typography.Text>
      )}
    </Flex>
  );
}

function attentionPanel(reminders: HomeDashboardDto['reminders']) {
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

  const items: CollapseProps['items'] = groups.map(({ key, title, group }) => ({
    key,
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
    children: reminderContent(group),
  }));

  return <Collapse className={styles.attentionCollapse} bordered={false} items={items} />;
}

function quickActionMenu(actions: readonly HomeQuickActionDto[]): MenuProps['items'] {
  return (Object.keys(primitiveLabels) as HomeQuickActionDto['primitive'][]).flatMap(
    (primitive) => {
      const primitiveActions = actions.filter((action) => action.primitive === primitive);
      if (primitiveActions.length === 0) return [];
      return [
        {
          type: 'group' as const,
          label: primitiveLabels[primitive],
          children: primitiveActions.map((action) => ({
            key: action.operationTypeId,
            label: action.name,
          })),
        },
      ];
    },
  );
}

export function HomePage() {
  const { notification } = AntdApp.useApp();
  const query = useHomeDashboardQuery();
  const navigate = useNavigate();
  const rebuild = useBalanceRebuild();

  async function rebuildBalances(): Promise<void> {
    try {
      await rebuild.rebuild();
      notification.success({ message: 'Залишки відновлено з журналу' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відновити залишки'));
    }
  }

  if (query.isLoading) return <HomeDashboardSkeleton />;
  if (query.isError || !query.data) {
    return <AlertState description="Не вдалося завантажити головну сторінку" />;
  }

  const dashboard = query.data;
  const distributionRows = filterDistributionRowsWithProperty(dashboard.valueByLocation);
  const menuItems = quickActionMenu(dashboard.quickActions);

  return (
    <Page
      title="Головна"
      subtitle="Огляд обліку, стан залишків, місць зберігання та швидких операцій"
      actions={
        <Dropdown
          menu={{
            items: menuItems,
            onClick: ({ key }) =>
              void navigate({
                to: '/operations/new',
                search: { operationTypeId: key },
              }),
          }}
          trigger={['click']}
          disabled={dashboard.quickActions.length === 0}
        >
          <Button type="primary" icon={<PlusOutlined />}>
            Створити операцію <DownOutlined />
          </Button>
        </Dropdown>
      }
    >
      <div className={styles.body}>
        {!dashboard.setupProgress.complete && <SetupChecklist progress={dashboard.setupProgress} />}

        {dashboard.balanceHealth.status === 'MISMATCH' && (
          <Alert
            type="warning"
            showIcon
            message="Залишки не відповідають журналу операцій"
            action={
              <Button onClick={() => void rebuildBalances()} loading={rebuild.isPending}>
                Відновити залишки
              </Button>
            }
          />
        )}
        {dashboard.balanceHealth.status === 'UNREPLAYABLE' && (
          <Alert type="warning" showIcon message={dashboard.balanceHealth.message} />
        )}
        <div className={styles.kpiStrip}>
          <div className={`${styles.kpiItem} ${styles.primaryKpi}`}>
            <Statistic
              title="Загальна вартість"
              value={formatHryvnia(dashboard.summary.totalValueMinor)}
            />
          </div>
          <div className={styles.kpiItem}>
            <Statistic title="Позицій із залишком" value={dashboard.summary.positionCount} />
          </div>
          <div className={styles.kpiItem}>
            <Statistic title="Місць зберігання" value={dashboard.summary.locationCount} />
          </div>
          <div className={styles.kpiItem}>
            <Statistic
              title="Відповідальних осіб"
              value={dashboard.summary.responsiblePersonCount}
            />
          </div>
        </div>

        <div className={styles.contentGrid}>
          <section aria-labelledby="distribution-title">
            <div className={styles.sectionHeading}>
              <Typography.Title id="distribution-title" level={4}>
                Детальний розподіл
              </Typography.Title>
              <Typography.Text type="secondary">
                Місця зберігання та відповідальні особи
              </Typography.Text>
            </div>
            <div className={`${styles.surface} ${styles.tableSurface}`}>
              {distributionTable(distributionRows, dashboard.summary.totalValueMinor)}
            </div>
          </section>

          <section aria-labelledby="attention-title">
            <div className={styles.sectionHeading}>
              <Typography.Title id="attention-title" level={4}>
                Потребує уваги
              </Typography.Title>
              <Typography.Text type="secondary">Незавершені документи й операції</Typography.Text>
            </div>
            <div className={styles.surface}>{attentionPanel(dashboard.reminders)}</div>
          </section>
        </div>
      </div>
    </Page>
  );
}
