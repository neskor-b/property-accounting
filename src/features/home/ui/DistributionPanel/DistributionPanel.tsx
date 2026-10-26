import {
  Alert,
  Button,
  Empty,
  Flex,
  Pagination,
  Segmented,
  Select,
  Skeleton,
  Space,
  Typography,
} from 'antd';
import { lazy, Suspense, useState } from 'react';
import {
  hasOverlappingPositions,
  homeDimensionLabels,
} from '../../../../shared/home/balance-analytics';
import type { HomeOverviewDto, HomeDistributionDimension } from '../../../../shared/home/contract';
import type { HomeSelection } from '../../model/home-search-params';
import { getDistributionPresentation } from '../../model/distribution-presentation';
import { DistributionTable } from '../DistributionTable';
import { ChartBoundary } from '../ChartBoundary';
import styles from './DistributionPanel.module.css';

const loadChart = () => import('../DistributionChart/DistributionChart');
/** Owns only chart attempts; all durable analytics choices are reported to the route owner. */
export function DistributionPanel({
  overview,
  selection,
  onSelectionChange,
}: {
  readonly overview: HomeOverviewDto;
  readonly selection: HomeSelection;
  readonly onSelectionChange: (patch: Partial<HomeSelection>) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [Chart, setChart] = useState(() => lazy(loadChart));
  const distribution = overview.distributions.find(
    ({ dimension }) => dimension === selection.dimension,
  );
  if (!distribution) return <Empty description="Розподіл недоступний" />;
  const presentation = getDistributionPresentation({
    distribution,
    ...selection,
    totalValueMinor: overview.summary.totalValueMinor,
  });
  const table = () => onSelectionChange({ view: 'TABLE' });
  const fallback = (
    <Alert
      role="group"
      aria-live="off"
      type="warning"
      title="Не вдалося показати графік"
      action={
        <Space wrap>
          <Button onClick={table}>Показати таблицю</Button>
          <Button
            onClick={() => {
              setChart(() => lazy(loadChart));
              setAttempt((current) => current + 1);
            }}
          >
            Повторити
          </Button>
        </Space>
      }
    />
  );
  return (
    <Flex vertical gap="middle">
      <Flex wrap gap="middle">
        <label>
          Групувати за{' '}
          <Select
            className={styles.dimensionSelect}
            aria-label="Групувати за"
            value={selection.dimension}
            onChange={(dimension) => onSelectionChange({ dimension })}
            options={(Object.keys(homeDimensionLabels) as HomeDistributionDimension[]).map(
              (value) => ({
                value,
                label: homeDimensionLabels[value],
              }),
            )}
          />
        </label>
        <label>
          Показник{' '}
          <Segmented
            aria-label="Показник"
            value={selection.metric}
            onChange={(metric) => onSelectionChange({ metric: metric as HomeSelection['metric'] })}
            options={[
              { value: 'VALUE', label: 'Вартість' },
              { value: 'POSITIONS', label: 'Позиції' },
            ]}
          />
        </label>
        <label>
          Подання{' '}
          <Segmented
            aria-label="Подання"
            value={presentation.effectiveView}
            onChange={(view) => onSelectionChange({ view: view as HomeSelection['view'] })}
            options={[
              { value: 'BAR', label: 'Смуги' },
              { value: 'DONUT', label: 'Кільце', disabled: !presentation.donutAvailable },
              { value: 'TABLE', label: 'Таблиця' },
            ]}
          />
        </label>
      </Flex>
      <Typography.Text type="secondary">
        Поточний склад залишків; редагування реквізитів або ціни змінює розподіл.
      </Typography.Text>
      {hasOverlappingPositions(selection.dimension) && (
        <Typography.Text>Одна позиція може входити до кількох груп.</Typography.Text>
      )}
      {overview.summary.positionCount === 0 ? (
        <Empty description="Майна з позитивним залишком немає" />
      ) : (
        <>
          {overview.summary.totalValueMinor === 0 && (
            <Alert
              role="group"
              aria-live="off"
              type="info"
              title="Залишки є, їхня вартість — 0 грн"
              action={
                <Button onClick={() => onSelectionChange({ metric: 'POSITIONS' })}>
                  Показати позиції
                </Button>
              }
            />
          )}
          {presentation.notice && <Typography.Text>{presentation.notice}</Typography.Text>}
          {presentation.effectiveView === 'TABLE' ? (
            <DistributionTable
              groups={presentation.sortedGroups}
              dimension={selection.dimension}
              totalValueMinor={overview.summary.totalValueMinor}
              page={presentation.page}
              onPageChange={(page) => onSelectionChange({ page })}
            />
          ) : (
            <>
              <Button onClick={table}>Показати таблицю з точними даними та переходами</Button>
              <ChartBoundary key={attempt} fallback={fallback}>
                <Suspense
                  fallback={<Skeleton.Node active style={{ width: '100%', height: 420 }} />}
                >
                  <Chart
                    groups={
                      presentation.effectiveView === 'DONUT'
                        ? presentation.positiveGroups
                        : presentation.pageGroups
                    }
                    dimension={selection.dimension}
                    metric={selection.metric}
                    view={presentation.effectiveView}
                    maximum={presentation.maximum}
                    totalValueMinor={overview.summary.totalValueMinor}
                  />
                </Suspense>
              </ChartBoundary>
              {presentation.zeroGroupCount > 0 && (
                <Typography.Text>
                  Груп із нульовим показником: {presentation.zeroGroupCount}. Усі доступні в
                  таблиці.
                </Typography.Text>
              )}
              {presentation.effectiveView === 'BAR' && (
                <Pagination
                  current={presentation.page}
                  pageSize={10}
                  total={presentation.sortedGroups.length}
                  showSizeChanger={false}
                  onChange={(page) => onSelectionChange({ page })}
                  showTotal={(total) => `Усього груп: ${total}`}
                />
              )}
            </>
          )}
        </>
      )}
    </Flex>
  );
}
