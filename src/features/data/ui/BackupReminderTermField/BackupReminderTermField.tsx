import { useId } from 'react';
import { Flex, InputNumber } from 'antd';
import {
  BACKUP_REMINDER_TERM_LIMITS,
  setBackupReminderTermDays,
  useBackupReminderLedger,
} from '../../model/backup-reminder';

/** The reminder term on this machine; every valid change is saved at once. */
export function BackupReminderTermField() {
  const inputId = useId();
  const { termDays } = useBackupReminderLedger();
  return (
    <Flex align="center" gap="small" wrap>
      <label htmlFor={inputId}>Нагадувати про копію, якщо її не робили</label>
      <InputNumber
        id={inputId}
        min={BACKUP_REMINDER_TERM_LIMITS.min}
        max={BACKUP_REMINDER_TERM_LIMITS.max}
        precision={0}
        suffix="днів"
        value={termDays}
        onChange={(days) => {
          if (typeof days === 'number') setBackupReminderTermDays(days);
        }}
      />
    </Flex>
  );
}
