import { Alert, Button, Space, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { formatDateTime } from '../../../../renderer/lib/format-date';
import { useDataQualityReportQuery } from '../../api/data-quality-api';
import { reportProblemCount } from '../../model/data-quality-groups';
import { DataQualityGroups } from '../../ui/DataQualityGroups';

export function DataQualityPage() {
  const report = useDataQualityReportQuery();

  return (
    <Page
      stickyHeader={false}
      backTo="/tools"
      title="Перевірка даних"
      subtitle="Дрібні проблеми наповнення: картки з незаповненими атрибутами чи без ціни, схожі назви, особи без залишків, невикористані записи довідників"
      actions={
        <Button loading={report.isFetching} onClick={() => void report.refetch()}>
          Перевірити знову
        </Button>
      }
    >
      <QueryState
        query={report}
        loading="Перевіряємо дані…"
        failed="Не вдалося виконати перевірку даних"
      >
        {(data) => {
          const problemCount = reportProblemCount(data);
          return (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              <Alert
                type={problemCount === 0 ? 'success' : 'warning'}
                showIcon
                title={
                  problemCount === 0 ? 'Зауважень немає' : `Знайдено зауважень: ${problemCount}`
                }
                description={`Перевірено ${formatDateTime(data.checkedAt)}. Перевірка лише читає дані й нічого не змінює.`}
              />
              <DataQualityGroups report={data} />
              <Typography.Text type="secondary">
                Цілісність файла бази й журналу перевіряється окремо, у розділі{' '}
                <Link to="/data">«Дані»</Link>.
              </Typography.Text>
            </Space>
          );
        }}
      </QueryState>
    </Page>
  );
}
