import { Skeleton } from 'antd';
import styles from './HomeDashboardSkeleton.module.css';

export function HomeDashboardSkeleton() {
  return (
    <div aria-label="Завантаження головної сторінки" className={styles.page}>
      <div className={styles.header}>
        <Skeleton.Input active size="large" />
        <Skeleton.Button active />
      </div>
      <div className={styles.kpis}>
        {Array.from({ length: 4 }, (_, index) => (
          <div className={styles.surface} key={index}>
            <Skeleton active paragraph={{ rows: 1 }} title={false} />
          </div>
        ))}
      </div>
      <div className={styles.contentGrid}>
        <div className={styles.surface}>
          <Skeleton active paragraph={{ rows: 7 }} />
        </div>
        <div className={styles.surface}>
          <Skeleton active paragraph={{ rows: 4 }} />
        </div>
      </div>
    </div>
  );
}
