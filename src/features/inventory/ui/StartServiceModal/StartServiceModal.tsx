import { zodResolver } from '@hookform/resolvers/zod';
import {
  App as AntdApp,
  Alert,
  Button,
  Card,
  Collapse,
  DatePicker,
  Flex,
  Form,
  Modal,
  Steps,
  Typography,
} from 'antd';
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

const skipReasonText: Record<InventoryServiceStartReportDto['skipped'][number]['reason'], string> =
  {
    ZERO_BALANCE: 'залишок нульовий',
    ALREADY_IN_SERVICE: 'уже в експлуатації',
  };

const cardForms = { one: 'картка', few: 'картки', many: 'карток', other: 'картки' } as const;

/** Design §3.4 and §3.6: the start date first, then the report and an offer to attach a document. */
export function StartServiceModal({
  target,
  cardCount,
  open,
  onClose,
  onStarted,
}: StartServiceModalProps) {
  const [isStarting, setIsStarting] = useState(false);
  return (
    <Modal
      open={open}
      title="Почати експлуатацію"
      width={600}
      centered
      maskClosable={false}
      keyboard={!isStarting}
      closable={!isStarting}
      footer={null}
      onCancel={() => {
        if (!isStarting) onClose();
      }}
      destroyOnHidden
    >
      <StartServiceModalBody
        target={target}
        cardCount={cardCount}
        onClose={onClose}
        onStarted={onStarted}
        onStartingChange={setIsStarting}
      />
    </Modal>
  );
}

// Mounted only while the modal is open (`destroyOnHidden`), so every opening starts at the date step.
function StartServiceModalBody({
  target,
  cardCount,
  onClose,
  onStarted,
  onStartingChange,
}: Omit<StartServiceModalProps, 'open'> & {
  readonly onStartingChange: (pending: boolean) => void;
}) {
  const [outcome, setOutcome] = useState<ServiceStartOutcome | null>(null);

  return (
    <Flex vertical gap="large">
      <Steps
        size="small"
        current={outcome === null ? 0 : 1}
        items={[{ title: 'Дата початку' }, { title: 'Документ' }]}
      />
      {outcome === null ? (
        <ServiceStartDateStep
          target={target}
          cardCount={cardCount}
          onClose={onClose}
          onStartingChange={onStartingChange}
          onStarted={(started) => {
            setOutcome(started);
            onStarted?.();
          }}
        />
      ) : (
        <ServiceStartReportStep
          outcome={outcome}
          onClose={onClose}
          onBusyChange={onStartingChange}
        />
      )}
    </Flex>
  );
}

function ServiceStartDateStep({
  target,
  cardCount,
  onClose,
  onStarted,
  onStartingChange,
}: {
  readonly target: InventoryStartServiceRequest['target'];
  readonly cardCount: number;
  readonly onClose: () => void;
  readonly onStarted: (outcome: ServiceStartOutcome) => void;
  readonly onStartingChange: (pending: boolean) => void;
}) {
  const { notification } = AntdApp.useApp();
  const start = useInventoryStartServiceMutation();
  const [defaultValues] = useState(() => ({ servedSince: todayIsoDate() }));
  const { control, handleSubmit, formState, setError } = useForm<ServiceStartValues>({
    resolver: zodResolver(serviceStartSchema),
    defaultValues,
  });

  async function submit({ servedSince }: ServiceStartValues): Promise<void> {
    onStartingChange(true);
    try {
      const report = await start.mutateAsync({ target, servedSince });
      onStarted({ servedSince, report });
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося почати експлуатацію');
      if (failure?.code === 'INVENTORY_SERVICE_DATE_INVALID') {
        setError(
          'servedSince',
          { type: 'server', message: failure.message },
          { shouldFocus: true },
        );
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося почати експлуатацію'));
    } finally {
      onStartingChange(false);
    }
  }

  return (
    <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
      <Typography.Paragraph type="secondary">
        Від цієї дати рахуватиметься строк експлуатації.
        {cardCount > 1
          ? ` Вибрано ${formatUkrainianCount(cardCount, cardForms)}. Запуститься лише майно на зберіганні; решту покажемо у звіті.`
          : ''}
      </Typography.Paragraph>
      <Form.Item
        label="В експлуатації з"
        htmlFor="inventory-served-since"
        required
        extra="Для вживаного майна можна обрати дату до надходження. Майбутні дати недоступні."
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
              disabled={start.isPending}
              style={{ width: '100%' }}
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
      <Flex justify="flex-end" gap="small" className={styles.footer}>
        <Button onClick={onClose} disabled={start.isPending}>
          Скасувати
        </Button>
        <Button type="primary" htmlType="submit" loading={start.isPending}>
          Почати експлуатацію
        </Button>
      </Flex>
    </Form>
  );
}

function ServiceStartReportStep({
  outcome,
  onClose,
  onBusyChange,
}: {
  readonly outcome: ServiceStartOutcome;
  readonly onClose: () => void;
  readonly onBusyChange: (busy: boolean) => void;
}) {
  const [hasAttached, setHasAttached] = useState(false);
  const [isAttaching, setIsAttaching] = useState(false);
  const { report, servedSince } = outcome;
  const hasStarted = report.startedIds.length > 0;

  return (
    <Flex vertical gap="middle">
      <Alert
        type={hasStarted ? 'success' : 'warning'}
        showIcon
        title={
          hasStarted
            ? `Експлуатацію розпочато: ${formatUkrainianCount(report.startedIds.length, cardForms)}`
            : 'Жодну картку не запущено'
        }
        description={
          hasStarted
            ? `В експлуатації з ${dayjs(servedSince).format('DD.MM.YYYY')}. Запуск уже збережено.`
            : 'Перевірте причини пропуску нижче.'
        }
      />
      {report.skipped.length > 0 ? (
        <Collapse
          size="small"
          items={[
            {
              key: 'skipped',
              label: `Пропущено: ${formatUkrainianCount(report.skipped.length, cardForms)}`,
              children: (
                <ul className={styles.skippedList}>
                  {report.skipped.map((skipped) => (
                    <li key={skipped.inventoryItemId}>
                      № {skipped.inventoryNumber} — {skipReasonText[skipped.reason]}
                    </li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
      ) : null}
      {hasStarted ? (
        hasAttached ? (
          <Alert
            type="success"
            showIcon
            title="Документ прикріплено"
            description="Його можна переглянути на вкладці «Документи» картки майна."
          />
        ) : (
          <Card size="small" title="Прикріпити документ">
            <Typography.Paragraph type="secondary">
              Оберіть наявний документ або створіть новий, наприклад акт введення в експлуатацію.
              {report.startedIds.length > 1 ? ' Він прикріпиться до всіх запущених карток.' : ''}
            </Typography.Paragraph>
            <DocumentAttachPanel
              inventoryItemIds={report.startedIds}
              initialDocumentDate={servedSince}
              onAttached={() => setHasAttached(true)}
              onBusyChange={(busy) => {
                setIsAttaching(busy);
                onBusyChange(busy);
              }}
            />
          </Card>
        )
      ) : null}
      <Flex justify="flex-end" className={styles.footer}>
        {hasStarted && !hasAttached ? (
          <Button onClick={onClose} disabled={isAttaching}>
            Завершити без документа
          </Button>
        ) : (
          <Button type="primary" onClick={onClose}>
            Готово
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
