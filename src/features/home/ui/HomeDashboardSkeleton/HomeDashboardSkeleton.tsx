import { Card, Skeleton } from 'antd';

export function HomeDashboardSkeleton() {
  return <Card aria-label="Завантаження головної сторінки"><Skeleton active /></Card>;
}
