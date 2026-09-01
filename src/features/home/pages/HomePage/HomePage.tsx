import { Alert, Button, Card, Col, Empty, Flex, Progress, Row, Statistic, Table, Typography } from 'antd';
import { Link, useNavigate } from '@tanstack/react-router';
import { PageTitle, AlertState } from '../../../../renderer/lib/components';
import { formatHryvnia } from '../../../../renderer/lib/utils';
import type { HomeDashboardDto, HomeDocumentReminderDto, HomeOperationReminderDto } from '../../../../shared/contracts';
import { useHomeDashboardQuery } from '../../api/home-api';
import { HomeDashboardSkeleton } from '../../ui/HomeDashboardSkeleton';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { formatHomeSharePercent, getHomeSharePercent } from '../../model/home-share';
import { isDistributionParentRow } from '../../model/distribution-row';
import styles from './HomePage.module.css';

type DistributionRow = HomeDashboardDto['valueByLocation'][number]['children'][number] & {
  readonly children?: readonly DistributionRow[];
};

function distributionTable(items: HomeDashboardDto['valueByLocation'], total: number) {
  return <Table
    className={styles.distributionTable}
    size="small"
    pagination={false}
    rowKey={(item) => `${'children' in item ? 'location' : 'person'}:${item.referenceId ?? 'unassigned'}`}
    dataSource={[...items] as DistributionRow[]}
    rowClassName={(item) => isDistributionParentRow(item) ? styles.parentDistributionRow : ''}
    columns={[
      {
        title: 'Місце / відповідальна особа',
        align: 'left' as const,
        dataIndex: 'name',
        render: (name: string, item: DistributionRow) => {
          if (item.referenceId === null) return name;
          return 'children' in item
            ? <Link to="/inventory" search={{ query: '', locationId: item.referenceId }}>{name}</Link>
            : <Link to="/inventory" search={{ query: '', personId: item.referenceId }}>{name}</Link>;
        },
      },
      { title: 'Позицій', align: 'center' as const, dataIndex: 'positionCount' },
      { title: 'Вартість', align: 'center' as const, render: (_: unknown, item: DistributionRow) => formatHryvnia(item.valueMinor) },
      {
        title: 'Частка',
        align: 'center' as const,
        width: 190,
        render: (_: unknown, item: DistributionRow) => {
          const percent = getHomeSharePercent(item.valueMinor, total);
          return <Flex align="center" gap="small">
            <Progress className={styles.shareProgress} percent={percent} showInfo={false} size="small" />
            <Typography.Text className={styles.shareLabel}>{formatHomeSharePercent(item.valueMinor, total)}</Typography.Text>
          </Flex>;
        },
      },
    ]}
    expandable={{
      defaultExpandAllRows: false,
      rowExpandable: (item) => (item.children?.length ?? 0) > 0,
    }}
    childrenColumnName="children"
    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Залишків ще немає" /> }}
  />;
}

function reminderRow(item: HomeDocumentReminderDto | HomeOperationReminderDto) {
  const operation = 'operationId' in item;
  return <Flex key={operation ? item.operationId : item.documentId} vertical gap={2}>
    <Link to={operation ? '/operations/$operationId' : '/documents/$documentId'} params={operation ? { operationId: item.operationId } : { documentId: item.documentId }}>
      {operation ? `${item.operationTypeName} · ${item.operationDate}` : `${item.documentTypeName} · ${item.number ?? 'Без номера'}`}
    </Link>
    <Typography.Text type="secondary">{operation ? item.documentTypeName ?? 'Без документа' : item.statusName}</Typography.Text>
  </Flex>;
}

function reminderCard(title: string, group: { totalCount: number; items: readonly (HomeDocumentReminderDto | HomeOperationReminderDto)[] }) {
  return <Card title={title} size="small">
    {group.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Немає записів" /> : <Flex vertical gap="small">{group.items.map(reminderRow)}</Flex>}
    {group.totalCount > group.items.length && <Typography.Text type="secondary">Показано {group.items.length} із {group.totalCount}</Typography.Text>}
  </Card>;
}

function quickActionLabel(primitive: string) {
  return primitive === 'INCOMING' ? 'Надходження' : primitive === 'TRANSFER' ? 'Переміщення' : 'Вибуття';
}

export function HomePage() {
  const query = useHomeDashboardQuery();
  const navigate = useNavigate();
  const rebuild = useBalanceRebuild();
  if (query.isLoading) return <HomeDashboardSkeleton />;
  if (query.isError || !query.data) return <AlertState description="Не вдалося завантажити головну сторінку" />;
  const dashboard = query.data;
  return <section aria-labelledby="home-title" className={styles.page}>
    <PageTitle id="home-title">Головна</PageTitle>
    {dashboard.balanceHealth.status === 'MISMATCH' && <Alert type="warning" showIcon message="Залишки не відповідають журналу операцій" action={<Button onClick={() => void rebuild.rebuild()} loading={rebuild.isPending}>Відновити залишки</Button>} />}
    {dashboard.balanceHealth.status === 'UNREPLAYABLE' && <Alert type="warning" showIcon message={dashboard.balanceHealth.message} />}
    {rebuild.error && <Alert type="error" showIcon message={rebuild.error.message} />}
    <Card><Row gutter={[16, 16]}>
      <Col xs={24} md={12} xl={6}><Statistic title="Позицій із залишком" value={dashboard.summary.positionCount} /></Col>
      <Col xs={24} md={12} xl={6}><Statistic title="Загальна вартість" value={formatHryvnia(dashboard.summary.totalValueMinor)} /></Col>
      <Col xs={24} md={12} xl={6}><Statistic title="Місць зберігання" value={dashboard.summary.locationCount} /></Col>
      <Col xs={24} md={12} xl={6}><Statistic title="Відповідальних осіб" value={dashboard.summary.responsiblePersonCount} /></Col>
    </Row></Card>
    <Card title="Розподіл вартості">{distributionTable(dashboard.valueByLocation, dashboard.summary.totalValueMinor)}</Card>
    <Typography.Title level={4}>Потребує уваги</Typography.Title>
    <div className={styles.reminders}>
      {reminderCard('Непідписані документи', dashboard.reminders.unsignedDocuments)}
      {reminderCard('Підписані без проведення', dashboard.reminders.signedWithoutPostedOperation)}
      {reminderCard('Документи без завершального статусу', dashboard.reminders.unfinishedDocuments)}
      {reminderCard('Чернетки операцій', dashboard.reminders.draftOperations)}
    </div>
    <Card title="Швидкі дії"><Flex wrap gap="small">{dashboard.quickActions.length === 0 ? <Typography.Text>Активних типів операцій ще немає</Typography.Text> : dashboard.quickActions.map((action) => <Button key={action.operationTypeId} onClick={() => void navigate({ to: '/operations/new', search: { operationTypeId: action.operationTypeId } })}>{quickActionLabel(action.primitive)}: {action.name}</Button>)}</Flex></Card>
  </section>;
}
