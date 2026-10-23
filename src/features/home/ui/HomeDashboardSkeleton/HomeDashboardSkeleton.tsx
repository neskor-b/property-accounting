import { Skeleton } from 'antd';
/** Standard placeholder for the initial home read, without feature-specific styling. */
export function HomeDashboardSkeleton() {
  return <Skeleton active paragraph={{ rows: 4 }} />;
}
