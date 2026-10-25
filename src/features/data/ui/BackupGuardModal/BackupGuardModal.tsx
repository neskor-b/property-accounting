import { useState } from 'react';
import { Button, Flex, Modal, Typography } from 'antd';
import {
  playBackupGuardChoice,
  type BackupGuardChoice,
  type BackupGuardOutcome,
  type BackupGuardRequest,
} from '../../model/backup-guard';
import {
  BACKUP_GUARD_ACCEPT_LABEL,
  BACKUP_GUARD_CANCEL_LABEL,
  backupGuardCopy,
  importScaleText,
  lastBackupText,
} from '../../model/backup-guard-copy';
import { useBackupReminderLedger } from '../../model/backup-reminder';
import { useCreateBackupAction } from '../../model/use-create-backup-action';

type BackupGuardModalProps = {
  readonly request: BackupGuardRequest;
  /** Receives the settled choice once; the modal stays busy until its owner unmounts it. */
  readonly onSettled: (outcome: Promise<BackupGuardOutcome>) => void;
};

type ModalProgress =
  { readonly status: 'IDLE' } | { readonly status: 'BUSY'; readonly choice: BackupGuardChoice };

function ReminderLead() {
  const { lastBackupAt } = useBackupReminderLedger();
  const [now] = useState(() => new Date());
  return (
    <Typography.Paragraph style={{ marginBottom: 0 }}>
      {lastBackupText({ lastBackupAt, now })}
    </Typography.Paragraph>
  );
}

/**
 * The one backup question asked before a destructive action or on the reminder: «Скасувати», the
 * reason's decline button and «Так, обрати місце». While a choice plays out its button spins and
 * nothing else can be pressed.
 */
export function BackupGuardModal({ request, onSettled }: BackupGuardModalProps) {
  const [progress, setProgress] = useState<ModalProgress>({ status: 'IDLE' });
  const { create } = useCreateBackupAction();
  const copy = backupGuardCopy[request.reason];
  const busy = progress.status === 'BUSY';

  function choose(choice: BackupGuardChoice): void {
    setProgress({ status: 'BUSY', choice });
    onSettled(playBackupGuardChoice({ request, choice, createBackup: create }));
  }

  function cancel(): void {
    if (!busy) onSettled(Promise.resolve('CANCELLED'));
  }

  return (
    <Modal
      open
      title={copy.title}
      closable={!busy}
      mask={{ closable: !busy }}
      keyboard={!busy}
      onCancel={cancel}
      footer={
        <Flex justify="end" gap="small">
          <Button disabled={busy} onClick={cancel}>
            {BACKUP_GUARD_CANCEL_LABEL}
          </Button>
          <Button
            disabled={busy && progress.choice !== 'DECLINE'}
            loading={busy && progress.choice === 'DECLINE'}
            onClick={() => choose('DECLINE')}
          >
            {copy.declineLabel}
          </Button>
          <Button
            type="primary"
            disabled={busy && progress.choice !== 'ACCEPT'}
            loading={busy && progress.choice === 'ACCEPT'}
            onClick={() => choose('ACCEPT')}
          >
            {BACKUP_GUARD_ACCEPT_LABEL}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="small">
        {request.reason === 'REMINDER' && <ReminderLead />}
        {request.reason === 'EXCEL_IMPORT' && (
          <Typography.Paragraph style={{ marginBottom: 0 }}>
            {importScaleText(request.scale)}
          </Typography.Paragraph>
        )}
        {copy.body.map((paragraph) => (
          <Typography.Paragraph key={paragraph} style={{ marginBottom: 0 }}>
            {paragraph}
          </Typography.Paragraph>
        ))}
        {request.reason === 'REMINDER' && (
          // The modal lives above the router, so a plain hash link stands in for `Link`.
          <Typography.Link href="#/data" onClick={cancel}>
            Змінити термін
          </Typography.Link>
        )}
      </Flex>
    </Modal>
  );
}
