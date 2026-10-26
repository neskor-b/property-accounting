import { App as AntdApp, Alert, Button, Card, Flex, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useHomeDashboard } from '../../model/useHomeDashboard';
import { HomeSectionState } from '../../ui/HomeSectionState';
import { HomeQuickActions } from '../../ui/HomeQuickActions';
import { AttentionPanel } from '../../ui/AttentionPanel';
import { AnalyticsExportButton } from '../../ui/AnalyticsExportButton';
import { BalanceAnalyticsPanel } from '../../ui/BalanceAnalyticsPanel';
import { RecentOperations } from '../../ui/RecentOperations';
import { HomeTools } from '../../ui/HomeTools';
import { KpiStrip } from '../../ui/KpiStrip';
import { SetupChecklist } from '../../ui/SetupChecklist';
import styles from './HomePage.module.css';

/** Composes independent dashboard sections; journal health qualifies figures without hiding work. */
export function HomePage() {
  const dashboard = useHomeDashboard();
  const { notification } = AntdApp.useApp();
  const rebuild = useBalanceRebuild();
  // A check in flight is not a verdict: the notice appears only once a check has failed or
  // found a discrepancy, so opening the screen does not flash it.
  const unconfirmed =
    dashboard.health.isError ||
    (dashboard.health.data !== undefined && dashboard.health.data.status !== 'CONSISTENT');
  async function rebuildBalances(): Promise<void> {
    try {
      if ((await rebuild.rebuild()) === 'REBUILT') {
        notification.success({ message: 'Залишки відновлено з журналу' });
      }
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відновити залишки'));
    }
  }
  return (
    <Page
      stickyHeader={false}
      title="Головна"
      actions={<HomeQuickActions actions={dashboard.overview.data?.quickActions ?? []} />}
    >
      <Flex vertical gap="large">
        <div className={styles.liveAnnouncement} role="status" aria-live="polite" aria-atomic="true">
          <Typography.Text>{dashboard.announcement}</Typography.Text>
        </div>
        {dashboard.overview.data && !dashboard.overview.data.setupProgress.complete && (
          <SetupChecklist progress={dashboard.overview.data.setupProgress} />
        )}
        {unconfirmed && (
          <Alert
            role="group"
            aria-live="off"
            type="warning"
            title="Зведення та аналітика непідтверджені"
            description={
              dashboard.health.data?.status === 'UNREPLAYABLE'
                ? dashboard.health.data.message
                : 'Потрібна успішна перевірка відповідності залишків журналу.'
            }
            action={
              dashboard.health.data?.status === 'MISMATCH' ? (
                <Button loading={rebuild.isPending} onClick={() => void rebuildBalances()}>
                  Відновити залишки
                </Button>
              ) : (
                <Button
                  loading={dashboard.health.isFetching}
                  onClick={() => void dashboard.health.refetch()}
                >
                  Перевірити журнал
                </Button>
              )
            }
          />
        )}
        <Card title="Зведення">
          <HomeSectionState query={dashboard.overview} label="огляд">
            {(overview) => <KpiStrip summary={overview.summary} />}
          </HomeSectionState>
        </Card>
        <Card title="Потребує завершення">
          <HomeSectionState query={dashboard.reminders} label="нагадування">
            {(reminders) => (
              <AttentionPanel
                reminders={reminders}
                activeCategory={dashboard.selection.attention}
                onCategoryChange={(attention) => dashboard.onSelectionChange({ attention })}
              />
            )}
          </HomeSectionState>
        </Card>
        <Card
          title="Аналітика залишків"
          extra={<AnalyticsExportButton {...dashboard.analyticsExport} />}
        >
          <HomeSectionState query={dashboard.overview} label="аналітику залишків">
            {(overview) => (
              <Flex vertical gap="middle">
                <BalanceAnalyticsPanel
                  overview={overview}
                  selection={dashboard.selection}
                  relationships={dashboard.relationships}
                  relationshipPresentation={dashboard.relationshipPresentation}
                  onSelectionChange={dashboard.onSelectionChange}
                  onRelationshipDimensionChange={dashboard.onRelationshipDimensionChange}
                  onSwapRelationshipDimensions={dashboard.swapRelationshipDimensions}
                />
                {overview.summary.positionCount === 0 && (
                  <Flex gap="middle" wrap>
                    <Link to="/inventory/new">Додати перше майно</Link>
                    <Link to="/tools/excel-import">Імпорт з Excel</Link>
                  </Flex>
                )}
              </Flex>
            )}
          </HomeSectionState>
        </Card>
        <Card title="Останні внесені операції">
          <HomeSectionState query={dashboard.recent} label="останні операції">
            {(operations) => <RecentOperations operations={operations} />}
          </HomeSectionState>
        </Card>
        <Card title="Інструменти">
          <HomeTools />
        </Card>
      </Flex>
    </Page>
  );
}
