import { App as AntdApp, Alert, Button, Typography } from 'antd';
import { AlertState, Page } from '../../../../renderer/lib/components';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useHomeDashboardQuery } from '../../api/home-api';
import { filterDistributionRowsWithProperty } from '../../model/distribution-row';
import { AttentionPanel } from '../../ui/AttentionPanel';
import { CreateOperationMenu } from '../../ui/CreateOperationMenu';
import { DistributionTable } from '../../ui/DistributionTable';
import { HomeDashboardSkeleton } from '../../ui/HomeDashboardSkeleton';
import { KpiStrip } from '../../ui/KpiStrip';
import { SetupChecklist } from '../../ui/SetupChecklist';
import styles from './HomePage.module.css';

export function HomePage() {
  const { notification } = AntdApp.useApp();
  const query = useHomeDashboardQuery();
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

  return (
    <Page
      title="Головна"
      subtitle="Огляд обліку, стан залишків, місць зберігання та швидких операцій"
      actions={<CreateOperationMenu quickActions={dashboard.quickActions} />}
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
        <KpiStrip summary={dashboard.summary} />

        <div className={styles.contentGrid}>
          <section aria-labelledby="distribution-title">
            <div className={styles.sectionHeading}>
              <Typography.Title id="distribution-title" level={4} className={styles.sectionTitle}>
                Детальний розподіл
              </Typography.Title>
              <Typography.Text type="secondary">
                Місця зберігання та відповідальні особи
              </Typography.Text>
            </div>
            <div className={styles.surface}>
              <DistributionTable
                rows={filterDistributionRowsWithProperty(dashboard.valueByLocation)}
                totalValueMinor={dashboard.summary.totalValueMinor}
              />
            </div>
          </section>

          <section aria-labelledby="attention-title">
            <div className={styles.sectionHeading}>
              <Typography.Title id="attention-title" level={4} className={styles.sectionTitle}>
                Потребує уваги
              </Typography.Title>
              <Typography.Text type="secondary">Незавершені документи й операції</Typography.Text>
            </div>
            <div className={styles.surface}>
              <AttentionPanel reminders={dashboard.reminders} />
            </div>
          </section>
        </div>
      </div>
    </Page>
  );
}
