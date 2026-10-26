import { Bar } from '@ant-design/plots/es/core/plots/bar';
import { Pie } from '@ant-design/plots/es/core/plots/pie';
import { theme } from 'antd';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { homeDimensionLabels } from '../../../../shared/home/balance-analytics';
import type {
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../../shared/home/contract';
import type { HomeSelection } from '../../model/home-search-params';
import { formatDistributionShare } from '../../model/distribution-presentation';
import { homeInventorySearch } from '../../model/home-inventory-search';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';

function subscribeMotion(onChange: () => void): () => void {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
function motionSnapshot(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
/** Standard Ant Design Charts plots; its async render rejection is routed to the local boundary. */
export default function DistributionChart({
  groups,
  dimension,
  metric,
  view,
  maximum,
  totalValueMinor,
}: {
  readonly groups: readonly HomeDistributionRowDto[];
  readonly dimension: HomeDistributionDimension;
  readonly metric: HomeSelection['metric'];
  readonly view: 'BAR' | 'DONUT';
  readonly maximum: number;
  readonly totalValueMinor: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const reducedMotion = useSyncExternalStore(subscribeMotion, motionSnapshot);
  const { token } = theme.useToken();
  const navigate = useNavigate();
  useEffect(() => {
    if (!container.current) return;
    let active = true;
    const plotData = groups.map((group) => ({
      ...group,
      amount: metric === 'VALUE' ? group.valueMinor / 100 : group.positionCount,
    }));
    const tooltip = {
      title: (row: HomeDistributionRowDto) => row.name,
      items: [
        (row: HomeDistributionRowDto) => ({
          name: 'Вартість',
          value: formatHryvnia(row.valueMinor),
        }),
        (row: HomeDistributionRowDto) => ({ name: 'Позиції', value: row.positionCount }),
        (row: HomeDistributionRowDto) => ({
          name: 'Частка вартості',
          value: formatDistributionShare(row.valueMinor, totalValueMinor),
        }),
      ],
    };
    const shared = {
      data: plotData,
      height: 420,
      autoFit: true,
      animate: reducedMotion ? (false as const) : undefined,
      tooltip,
      theme: {
        defaultColor: token.colorPrimary,
        view: { viewFill: token.colorBgContainer },
        axis: { labelFill: token.colorText },
        legend: { itemLabelFill: token.colorText },
      },
    };
    const plot =
      view === 'BAR'
        ? new Bar(container.current, {
            ...shared,
            xField: 'key',
            yField: 'amount',
            colorField: 'key',
            legend: false,
            scale: {
              y: { domain: [0, metric === 'VALUE' ? maximum / 100 : maximum], nice: false },
            },
            axis: {
              x: {
                labelFormatter: (key: string) => groups.find((row) => row.key === key)?.name ?? key,
                labelAutoWrap: true,
                labelAutoEllipsis: true,
                labelWordWrapWidth: 160,
              },
              y: { title: metric === 'VALUE' ? 'грн' : 'Позиції' },
            },
          })
        : new Pie(container.current, {
            ...shared,
            angleField: 'amount',
            colorField: 'key',
            innerRadius: 0.6,
            legend: {
              color: {
                itemLabelText: (row: { label: string }) =>
                  groups.find((group) => group.key === row.label)?.name ?? row.label,
              },
            },
            label: { text: 'name' },
          });
    // Plots' wrapper discards render promises. Observe its public G2 renderer before the first render.
    const render = plot.chart.render.bind(plot.chart);
    plot.chart.render = (...args) =>
      render(...args).catch((error: unknown) => {
        if (active)
          setFailure(error instanceof Error ? error : new Error('Chart rendering failed'));
        return plot.chart;
      });
    plot.chart.on('element:click', (event: { data?: { data?: { key?: string } } }) => {
      const group = groups.find((row) => row.key === event.data?.data?.key);
      if (group)
        void navigate({
          to: '/inventory',
          search: homeInventorySearch([
            { dimension, key: group.key, referenceId: group.referenceId },
          ]),
        });
    });
    try {
      plot.render();
    } catch (error) {
      queueMicrotask(() => {
        if (active)
          setFailure(error instanceof Error ? error : new Error('Chart initialization failed'));
      });
    }
    return () => {
      active = false;
      plot.destroy();
    };
  }, [
    groups,
    dimension,
    metric,
    view,
    maximum,
    totalValueMinor,
    reducedMotion,
    token.colorPrimary,
    token.colorBgContainer,
    token.colorText,
    navigate,
  ]);
  if (failure) throw failure;
  return (
    <div
      ref={container}
      role="img"
      aria-label={`${homeDimensionLabels[dimension]}: ${metric === 'VALUE' ? 'вартість' : 'позиції'}. Точні дані та посилання доступні в таблиці.`}
    />
  );
}
