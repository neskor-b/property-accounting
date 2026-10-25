import { WarningOutlined } from '@ant-design/icons';
import { Button, theme } from 'antd';
import { useBackupGuard } from '../../model/backup-guard';
import { useBackupReminderState } from '../../model/backup-reminder';
import styles from './BackupReminderBadge.module.css';

/**
 * The window strip's reminder to back up: renders nothing unless the reminder is due. Pressing it
 * opens the backup question. It pulses three times each time it appears, then stays still.
 * Requires `BackupGuardProvider` above it.
 */
export function BackupReminderBadge() {
  const reminder = useBackupReminderState();
  const { guard } = useBackupGuard();
  const { token } = theme.useToken();

  if (reminder.status === 'HIDDEN') return null;

  return (
    <span className={styles.badge}>
      <Button
        size="small"
        shape="round"
        aria-label="Час зробити резервну копію"
        icon={<WarningOutlined aria-hidden="true" />}
        style={{
          backgroundColor: token.colorWarningBg,
          borderColor: token.colorWarningBorder,
          color: token.colorWarningText,
        }}
        onClick={() => void guard({ reason: 'REMINDER' })}
      >
        Резервна копія
      </Button>
    </span>
  );
}
