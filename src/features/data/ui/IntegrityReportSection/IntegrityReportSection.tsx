import { Alert, Button, Card, Descriptions, Flex, Tag, Typography } from 'antd';
import type { DataIntegrityReportDto } from '../../../../shared/contracts';
import { InfoHint } from '../../../../renderer/lib/components';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { useDataIntegrityQuery } from '../../api/data-api';

type IntegrityReportSectionProps = {
  readonly checkRequested: boolean;
  readonly onCheckRequested: () => void;
};

function pagesRow(report: DataIntegrityReportDto) {
  if (report.pages.status === 'OK') {
    return <Tag color="success">Пошкоджень не виявлено</Tag>;
  }
  return (
    <Flex vertical gap="small" align="flex-start">
      <Tag color="error">Виявлено пошкодження</Tag>
      {report.pages.problems.map((problem) => (
        <Typography.Text key={problem} type="secondary">
          {problem}
        </Typography.Text>
      ))}
    </Flex>
  );
}

function referencesRow(report: DataIntegrityReportDto) {
  if (report.references.status === 'OK') {
    return <Tag color="success">Усі звʼязки цілі</Tag>;
  }
  return (
    <Flex vertical gap="small" align="flex-start">
      <Tag color="error">Порушені звʼязки між записами</Tag>
      {report.references.problems.map((problem) => (
        <Typography.Text key={`${problem.table}-${problem.rowId}-${problem.constraintIndex}`} type="secondary">
          {problem.table} → {problem.parentTable}
        </Typography.Text>
      ))}
      {report.references.hasMore && (
        <Typography.Text type="secondary">Показано перші 20 порушень</Typography.Text>
      )}
    </Flex>
  );
}

export function IntegrityReportSection({
  checkRequested,
  onCheckRequested,
}: IntegrityReportSectionProps) {
  const report = useDataIntegrityQuery({ enabled: checkRequested });
  const rebuild = useBalanceRebuild();

  return (
    <Card
      id="integrity"
      title={
        <Flex align="center" gap={6}>
          Перевірка цілісності
          <InfoHint text="Три рівні перевірки: цілість файлу бази, зовнішні ключі й збіг залишків із журналом операцій. Сама перевірка нічого не змінює." />
        </Flex>
      }
    >
      <Flex vertical gap="middle" align="flex-start">
        <Button loading={report.isFetching} onClick={onCheckRequested}>
          Перевірити цілісність даних
        </Button>

        {report.isError && (
          <Alert type="error" showIcon title="Не вдалося перевірити цілісність даних" />
        )}

        {report.data && (
          <Descriptions column={1} bordered size="small" style={{ width: '100%' }}>
            <Descriptions.Item label="Файл бази">{pagesRow(report.data)}</Descriptions.Item>
            <Descriptions.Item label="Звʼязки між записами">
              {referencesRow(report.data)}
            </Descriptions.Item>
            <Descriptions.Item label="Залишки проти журналу">
              <Flex vertical gap="small" align="flex-start">
                {report.data.balances.status === 'CONSISTENT' && (
                  <Tag color="success">Залишки сходяться з журналом</Tag>
                )}
                {report.data.balances.status === 'MISMATCH' && (
                  <>
                    <Tag color="warning">Залишки розійшлися з журналом</Tag>
                    <Button
                      type="primary"
                      loading={rebuild.isPending}
                      onClick={() => {
                        void rebuild.rebuild();
                      }}
                    >
                      Відновити залишки з журналу
                    </Button>
                  </>
                )}
                {report.data.balances.status === 'UNREPLAYABLE' && (
                  <Alert type="warning" showIcon title={report.data.balances.message} />
                )}
              </Flex>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Flex>
    </Card>
  );
}
