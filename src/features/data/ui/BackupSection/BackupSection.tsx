import { Alert, Button, Card, Flex, Typography } from 'antd';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateBackupMutation } from '../../api/data-api';

function megabytes(byteLength: number): string {
  return `${(byteLength / (1024 * 1024)).toFixed(2)} МБ`;
}

export function BackupSection() {
  const backup = useCreateBackupMutation();
  const failure = publicErrorOf(backup.error, 'Не вдалося створити резервну копію');
  const created = backup.data?.status === 'CREATED' ? backup.data : null;

  return (
    <Card id="backup" title="Резервна копія">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Копія містить і дані обліку, і всю конфігурацію: типи операцій, типи документів,
          статуси й довідники. Один файл, який відкривається на macOS і на Windows.
        </Typography.Paragraph>
        <Button
          type="primary"
          loading={backup.isPending}
          onClick={() => backup.mutate()}
        >
          Створити резервну копію
        </Button>
        {created && (
          <Alert
            type="success"
            showIcon
            title="Резервну копію створено"
            description={`${created.path} · ${megabytes(created.byteLength)}`}
          />
        )}
        {failure && (
          <Alert
            type="error"
            showIcon
            title={failure.message}
            description={
              failure.code === 'BACKUP_SNAPSHOT_CORRUPT'
                ? 'Поки цілісність бази порушена, копія не створюється: пошкоджена копія гірша за відсутню. Файл робочої бази можна зберегти вручну — його шлях і кнопка «Показати в теці» вище, у розділі «Робоча база».'
                : undefined
            }
          />
        )}
      </Flex>
    </Card>
  );
}
