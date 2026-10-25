import { App as AntdApp } from 'antd';
import { failureNotification, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { useCreateBackupMutation } from '../api/data-api';
import type { CreateBackupResult } from './backup-guard';

function megabytes(byteLength: number): string {
  return `${(byteLength / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * The one way to create a backup from the interface: opens the save dialog, shows the success or
 * refusal toast, and resolves what happened. `CANCELLED` means the user closed the dialog;
 * `FAILED` means the refusal toast was shown. Never throws.
 */
export function useCreateBackupAction(): {
  readonly create: () => Promise<CreateBackupResult>;
  readonly isPending: boolean;
} {
  const { notification } = AntdApp.useApp();
  const backup = useCreateBackupMutation();

  async function create(): Promise<CreateBackupResult> {
    try {
      const outcome = await backup.mutateAsync();
      if (outcome.status !== 'CREATED') return 'CANCELLED';
      notification.success({
        message: 'Резервну копію створено',
        description: `${outcome.path} · ${megabytes(outcome.byteLength)}`,
      });
      return 'CREATED';
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити резервну копію');
      notification.error({
        ...failureNotification(error, 'Не вдалося створити резервну копію'),
        description:
          failure?.code === 'BACKUP_SNAPSHOT_CORRUPT'
            ? 'Поки цілісність бази порушена, копія не створюється. Файл робочої бази можна зберегти вручну через розділ «Робоча база».'
            : failure?.message,
      });
      return 'FAILED';
    }
  }

  return { create, isPending: backup.isPending };
}
