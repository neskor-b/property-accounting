import { Statistic } from 'antd';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import type { HomeDashboardDto } from '../../../../shared/home/contract';

import styles from './KpiStrip.module.css';

type KpiStripProps = {
  readonly summary: HomeDashboardDto['summary'];
};

const numberContentStyle = { fontVariantNumeric: 'tabular-nums' } as const;

const primaryContentStyle = {
  ...numberContentStyle,
  color: 'var(--ant-color-primary)',
  fontSize: 30,
  fontWeight: 650,
} as const;

/** Four headline figures of the stock summary; total value is emphasised. */
export function KpiStrip({ summary }: KpiStripProps) {
  return (
    <div className={styles.strip}>
      <div className={`${styles.item} ${styles.primary}`}>
        <Statistic
          title="Загальна вартість"
          value={formatHryvnia(summary.totalValueMinor)}
          styles={{ content: primaryContentStyle }}
        />
      </div>
      <div className={styles.item}>
        <Statistic
          title="Позицій із залишком"
          value={summary.positionCount}
          styles={{ content: numberContentStyle }}
        />
      </div>
      <div className={styles.item}>
        <Statistic
          title="Місць зберігання"
          value={summary.locationCount}
          styles={{ content: numberContentStyle }}
        />
      </div>
      <div className={styles.item}>
        <Statistic
          title="Відповідальних осіб"
          value={summary.responsiblePersonCount}
          styles={{ content: numberContentStyle }}
        />
      </div>
    </div>
  );
}
