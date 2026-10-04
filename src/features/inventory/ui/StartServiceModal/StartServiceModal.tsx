import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, DatePicker, Flex, Form, Modal, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { InventoryServiceStartReportDto } from '../../../../shared/contracts';
import type { InventoryStartServiceRequest } from '../../../../shared/schemas';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useInventoryStartServiceMutation } from '../../api/inventory-api';
import { todayIsoDate } from '../../model/inventory-create-schema';
import { serviceStartSchema, type ServiceStartValues } from '../../model/service-start-schema';
import { DocumentAttachPanel } from '../DocumentAttachPanel';
import styles from './StartServiceModal.module.css';

type StartServiceModalProps = {
  readonly target: InventoryStartServiceRequest['target'];
  readonly cardCount: number;
  readonly open: boolean;
  readonly onClose: () => void;
  // Called once the start is recorded, before the report is shown: the caller refreshes what it
  // owns (a selection) without waiting for the user to leave the report.
  readonly onStarted?: () => void;
};

type ServiceStartOutcome = {
  readonly servedSince: string;
  readonly report: InventoryServiceStartReportDto;
};

const skipReasonText: Record<InventoryServiceStartReportDto['skipped'][number]['reason'], string> = {
  ZERO_BALANCE: 'залишок нульовий',
  ALREADY_IN_SERVICE: 'уже в експлуатації',
};

const cardForms = { one: 'картка', few: 'картки', many: 'карток', other: 'картки' } as const;

/** Design §3.4 and §3.6: the start date first, then the report and an offer to attach a document. */
export function StartServiceModal({ target, cardCount, open, onClose, onStarted }: StartServiceModalProps) {
  return (
    <Modal
      open={open}
      title="Почати експлуатацію"
      width={720}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      <StartServiceModalBody target={target} cardCount={cardCount} onClose={onClose} onStarted={onStarted} />
    </Modal>
  );
}

// Mounted only while the modal is open (`destroyOnHidden`), so every opening starts at the date step.
function StartServiceModalBody({
  target,
  cardCount,
  onClose,
  onStarted,
}: Omit<StartServiceModalProps, 'open'>) {
  const [outcome, setOutcome] = useState<ServiceStartOutcome | null>(null);

  if (outcome === null) {
    return (
      <ServiceStartDateStep
        target={target}
        cardCount={cardCount}
        onClose={onClose}
        onStarted={(started) => {
          setOutcome(started);
          onStarted?.();
        }}
      />
    );
  }
  return <ServiceStartReportStep outcome={outcome} onClose={onClose} />;
}

function ServiceStartDateStep({
  target,
  cardCount,
  onClose,
  onStarted,
}: {
  readonly target: InventoryStartServiceRequest['target'];
  readonly cardCount: number;
  readonly onClose: () => void;
  readonly onStarted: (outcome: ServiceStartOutcome) => void;
}) {
  const { notification } = AntdApp.useApp();
  const start = useInventoryStartServiceMutation();
  const [defaultValues] = useState(() => ({ servedSince: todayIsoDate() }));
  const { control, handleSubmit, formState, setError } = useForm<ServiceStartValues>({
    resolver: zodResolver(serviceStartSchema),
    defaultValues,
  });

  async function submit({ servedSince }: ServiceStartValues): Promise<void> {
    try {
      const report = await start.mutateAsync({ target, servedSince });
      onStarted({ servedSince, report });
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося почати експлуатацію');
      if (failure?.code === 'INVENTORY_SERVICE_DATE_INVALID') {
        setError('servedSince', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося почати експлуатацію'));
    }
  }

  return (
    <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
      {cardCount > 1 ? (
        <Typography.Paragraph>
          Вибрано {formatUkrainianCount(cardCount, cardForms)}. Запуститься лише майно на зберіганні,
          решту буде пропущено з причиною.
        </Typography.Paragraph>
      ) : null}
      <Form.Item
        label="В експлуатації з"
        htmlFor="inventory-served-since"
        required
        validateStatus={formState.errors.servedSince ? 'error' : undefined}
        help={formState.errors.servedSince?.message}
      >
        <Controller
          control={control}
          name="servedSince"
          render={({ field }) => (
            <DatePicker
              id="inventory-served-since"
              autoFocus
              value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
              onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
              onBlur={field.onBlur}
              // Earlier than the balance period is allowed: used property arrives already in service.
              disabledDate={(date) => date.isAfter(dayjs(), 'day')}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
          )}
        />
      </Form.Item>
      <Flex justify="flex-end" gap="small">
        <Button onClick={onClose} disabled={start.isPending}>
          Скасувати
        </Button>
        <Button type="primary" htmlType="submit" loading={start.isPending}>
          Почати
        </Button>
      </Flex>
    </Form>
  );
}

function ServiceStartReportStep({
  outcome,
  onClose,
}: {
  readonly outcome: ServiceStartOutcome;
  readonly onClose: () => void;
}) {
  const [hasAttached, setHasAttached] = useState(false);
  const { report, servedSince } = outcome;
  const hasStarted = report.startedIds.length > 0;

  return (
    <Flex vertical gap="middle">
      <Typography.Text>
        {hasStarted
          ? `Розпочато експлуатацію: ${formatUkrainianCount(report.startedIds.length, cardForms)}.`
          : 'Жодну картку не запущено.'}
      </Typography.Text>
      {report.skipped.length > 0 ? (
        <div>
          <Typography.Text>Пропущено: {formatUkrainianCount(report.skipped.length, cardForms)}</Typography.Text>
          <ul className={styles.skippedList}>
            {report.skipped.map((skipped) => (
              <li key={skipped.inventoryItemId}>
                <Typography.Text>
                  № {skipped.inventoryNumber} — {skipReasonText[skipped.reason]}
                </Typography.Text>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {hasStarted ? (
        <Flex vertical gap="small">
          <Typography.Title level={5} style={{ margin: 0 }}>
            Прикріпити документ
          </Typography.Title>
          <Typography.Text type="secondary">
            Наприклад, акт введення в експлуатацію. Документ прикріпиться до всіх запущених карток.
          </Typography.Text>
          <DocumentAttachPanel
            inventoryItemIds={report.startedIds}
            initialDocumentDate={servedSince}
            onAttached={() => setHasAttached(true)}
          />
        </Flex>
      ) : null}
      <Flex justify="flex-end">
        {hasStarted && !hasAttached ? (
          <Button onClick={onClose}>Пропустити</Button>
        ) : (
          <Button type="primary" onClick={onClose}>
            Готово
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
