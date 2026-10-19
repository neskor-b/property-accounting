import { Alert, App as AntdApp, Button, Card, Flex, Form, Select, Spin, Typography } from 'antd';
import type { UseQueryResult } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { InfoHint } from '../../../../renderer/lib/components';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type {
  TemplateAutofillDto,
  TemplateFormDto,
} from '../../../../shared/document-templates/contract';
import { isOperationValue, type GenerationFormValues } from '../../model/generation-form-schema';
import {
  hasManualValues,
  operationOptionLabels,
  rowHasOperationValues,
  type TemplateSettings,
} from '../../model/operation-autofill';
import type { OperationAutofill } from './useOperationAutofill';
import { useTargetFills } from './useTargetFills';
import styles from './GenerationForm.module.css';

/** The generation refused the chosen operation as its source (`GENERATION_SOURCE_INVALID`). */
export type SourceRejection = { readonly operationId: string; readonly message: string };

type Props = {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  // The document's operations as read for this template.
  readonly source: UseQueryResult<TemplateAutofillDto>;
  readonly autofill: OperationAutofill;
  readonly rejection: SourceRejection | null;
  // The user chose a source again after a refusal: the refusal no longer applies.
  readonly onRejectionSettled: () => void;
};

// The option of the manual mode; operation ids are UUIDs, so it never names an operation.
const manualSource = 'MANUAL';

// «із 1 блока», «із 5 блоків»: the count follows «із», so the noun is genitive.
const blockForms = { one: 'блока', few: 'блоків', many: 'блоків', other: 'блока' } as const;

/**
 * The source of the generation form (specification §8.8 «Подання автозаповнення»): the choice
 * between the document's operations and the manual mode, and the state of filling from the chosen
 * one — loading, read failure, applying, coverage, draft, saved choices, refusal at generation.
 * Not shown when the document has no operations. Runs under the form's `FormProvider`; the source
 * query and the autofill hook come from the form, which owns them once.
 */
export function AutofillSourceBar({
  form,
  settings,
  source,
  autofill,
  rejection,
  onRejectionSettled,
}: Props) {
  const id = useId();
  const { modal } = AntdApp.useApp();
  const { control, getValues } = useFormContext<GenerationFormValues>();
  const { isDirty } = useFormState({ control });
  const operationId = useWatch({ control, name: 'autofill.operationId' });
  const fills = useTargetFills({ form, settings, operation: autofill.selected });
  const [changedOverEdits, setChangedOverEdits] = useState(false);
  const { selected, application } = autofill;
  const operations = source.data?.operations ?? [];
  const rejected = rejection !== null && rejection.operationId === operationId;

  function confirmManual(): Promise<boolean> {
    return new Promise((resolve) => {
      modal.confirm({
        title: 'Заповнити вручну?',
        content:
          'Значення з операції буде очищено, незмінені рядки операції — прибрано. Ручні правки залишаться.',
        okText: 'Очистити',
        cancelText: 'Скасувати',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }

  async function chooseManual(): Promise<void> {
    const values = getValues();
    const holdsOperation =
      values.fields.some((cell) => isOperationValue(cell) && cell.value.trim() !== '') ||
      values.lists.some((list) => list.rows.some(rowHasOperationValues));
    if (holdsOperation && !(await confirmManual())) return;
    onRejectionSettled();
    setChangedOverEdits(false);
    autofill.fillManually();
  }

  function chooseSource(value: string): void {
    if (value === manualSource) {
      void chooseManual();
      return;
    }
    // After a refusal the same operation may be applied again, as it reads after a refresh.
    if (value === selected?.id && !rejected) return;
    onRejectionSettled();
    setChangedOverEdits(selected !== null && hasManualValues(getValues()));
    void autofill.selectOperation(value);
  }

  if (source.isLoading)
    return (
      <div className={styles.wide} role="status">
        <Flex align="center" gap="small">
          <Spin size="small" />
          <Typography.Text type="secondary">Завантаження операцій документа…</Typography.Text>
        </Flex>
      </div>
    );

  if (source.isError && application.status === 'undecided')
    return (
      <Alert
        className={styles.wide}
        type="error"
        showIcon
        title="Не вдалося завантажити операції документа"
        description="Введені значення збережено. Спробуйте ще раз або заповніть поля вручну."
        action={
          <Flex vertical gap="small">
            <Button size="small" loading={source.isFetching} onClick={() => void source.refetch()}>
              Повторити
            </Button>
            <Button size="small" onClick={() => autofill.fillManually()}>
              Заповнювати вручну
            </Button>
          </Flex>
        }
      />
    );

  // A refusal stays on screen with its way out even when no operation is left to choose.
  if (operations.length === 0 && !rejected) return null;

  const labels = operationOptionLabels(operations);
  const value =
    selected?.id ??
    (operationId === null && application.status !== 'undecided' ? manualSource : undefined);
  const reachable = selected === null ? 0 : selected.coverage.filled + selected.coverage.choose;
  const fromOperation = fills.filter(({ fill }) => fill.origin === 'OPERATION').length;
  const total = selected?.coverage.total ?? 0;
  const savedChoice = fills.some(({ target }) => target.resolution.fromSavedChoice);
  const changeable = fills.some(
    ({ target }) => target.kind !== 'LIST' && target.resolution.options.length > 0,
  );

  return (
    <Card size="small" className={`${styles.card} ${styles.wide}`}>
      <Flex vertical gap="small">
        <Form.Item
          label="Заповнити з операції"
          htmlFor={`${id}-source`}
          style={{ marginBottom: 0 }}
          extra={
            <span id={`${id}-explanation`}>
              Дані підставляються з однієї операції. Їх можна змінити перед формуванням.
            </span>
          }
        >
          <Select
            id={`${id}-source`}
            aria-describedby={`${id}-explanation`}
            value={value}
            placeholder="Оберіть операцію"
            onChange={chooseSource}
            options={[
              ...operations.map((operation) => ({
                value: operation.id,
                label: labels.get(operation.id) ?? '',
              })),
              { value: manualSource, label: 'Заповнити вручну' },
            ]}
            optionRender={(option) => <span className={styles.optionText}>{option.label}</span>}
          />
        </Form.Item>

        <div className={styles.sourceStatus} aria-live="polite">
          {selected !== null && reachable === 0 ? (
            <Typography.Text type="secondary">
              Ця операція не має даних для автозаповнення цього шаблону. Заповніть поля вручну.
            </Typography.Text>
          ) : null}
          {selected !== null && reachable > 0 ? (
            <Flex align="center" gap={6}>
              <Typography.Text>
                З операції: {fromOperation} із {formatUkrainianCount(total, blockForms)}
              </Typography.Text>
              <InfoHint text="Блок — один учасник, одне поле місця чи дати, майно поза списками або один список." />
            </Flex>
          ) : null}
          {application.status === 'applying' ? (
            <Flex align="center" gap="small">
              <Spin size="small" />
              <Typography.Text type="secondary">Заповнення з операції…</Typography.Text>
            </Flex>
          ) : null}
          {application.status === 'undecided' && isDirty ? (
            <Typography.Text>
              Ви вже почали заповнювати форму, тому операцію не підставлено автоматично. Оберіть
              джерело, щоб підставити її дані.
            </Typography.Text>
          ) : null}
          {changedOverEdits && selected !== null ? (
            <Typography.Text>
              Операцію змінено. Ручні правки збережено — перевірте їх відповідність новій операції.
            </Typography.Text>
          ) : null}
          {application.status === 'failed' ? (
            <Typography.Text type="warning">
              Не всі значення з операції вдалося підставити. Перевірте поля:{' '}
              {application.fieldsToCheck.join(', ')}.
            </Typography.Text>
          ) : null}
        </div>

        {selected?.state === 'DRAFT' ? (
          <Alert
            type="warning"
            showIcon
            role="status"
            title="Операція ще не проведена, дані можуть змінитися."
          />
        ) : null}

        {savedChoice || (changeable && !autofill.savedChoicesRevealed) ? (
          <Flex wrap align="baseline" gap="small">
            {savedChoice ? (
              <Typography.Text>Використано попередній вибір сторін і дат.</Typography.Text>
            ) : null}
            {autofill.savedChoicesRevealed ? null : (
              <Button
                type="link"
                size="small"
                style={{ paddingInline: 0 }}
                aria-describedby={`${id}-remembered`}
                onClick={autofill.revealSavedChoices}
              >
                {savedChoice ? 'Переглянути й змінити' : 'Змінити джерела заповнення'}
              </Button>
            )}
            <Typography.Text id={`${id}-remembered`} type="secondary">
              Новий вибір запам’ятається після формування документа.
            </Typography.Text>
          </Flex>
        ) : null}

        {rejected ? (
          <Alert
            type="error"
            showIcon
            title="Цю операцію більше не можна використати як джерело"
            description={`${rejection.message} Введені значення збережено.`}
            action={
              <Flex vertical gap="small">
                <Button
                  size="small"
                  loading={source.isFetching}
                  onClick={() => void source.refetch()}
                >
                  Оновити операції
                </Button>
                <Button size="small" onClick={() => void chooseManual()}>
                  Заповнити вручну
                </Button>
              </Flex>
            }
          />
        ) : null}
      </Flex>
    </Card>
  );
}
