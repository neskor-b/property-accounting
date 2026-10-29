import { useComputationPreview } from './ComputedValue';
import { Button, Card, Form, Input, Progress, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import type { TemplateFormDto } from '../../../../shared/document-templates/contract';
import { generationCompleteness } from '../../model/generation-completeness';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import styles from './GenerationForm.module.css';

/** What keeps «Сформувати» busy: the request itself, or a source still being applied. */
export type GenerationBusy = 'GENERATING' | 'APPLYING' | null;

type Props = {
  readonly form: TemplateFormDto;
  readonly busy: GenerationBusy;
};

export function GenerationSummary({ form, busy }: Props) {
  const id = useId();
  const { control } = useFormContext<GenerationFormValues>();
  const titleError = useFormState({ control, name: 'title' }).errors.title;
  const computation = useComputationPreview();
  const watchedCompleteness = useWatch({
    control,
    compute: (values) => generationCompleteness(form, values),
  });
  const resolvedComputed = new Set(
    computation.fieldKinds
      .filter(
        (setting) =>
          setting.kind === 'COMPUTED' &&
          setting.list === null &&
          (computation.preview?.values.fields[setting.name] ?? '').trim() !== '',
      )
      .map((setting) => setting.name),
  );
  const completeness = {
    ...watchedCompleteness,
    unfilled: watchedCompleteness.unfilled.filter((name) => !resolvedComputed.has(name)),
  };
  const filled = completeness.total - completeness.unfilled.length;
  const percent = completeness.total === 0 ? 100 : Math.round((filled / completeness.total) * 100);
  const isComplete = completeness.unfilled.length === 0;
  const counter = `Заповнені поля: ${filled} із ${completeness.total}`;

  return (
    <Card size="small" title="Документ" className={styles.card}>
      <div className={styles.summary}>
        <Form.Item
          label="Назва документа"
          htmlFor={`${id}-title`}
          validateStatus={titleError ? 'error' : undefined}
          help={titleError?.message}
          style={{ marginBottom: 0 }}
        >
          <Controller
            name="title"
            control={control}
            render={({ field }) => (
              <Input.TextArea id={`${id}-title`} {...field} autoSize={{ minRows: 1, maxRows: 4 }} />
            )}
          />
        </Form.Item>

        {completeness.total > 0 ? (
          <div>
            <div className={styles.progressHead}>
              <Typography.Text>{counter}</Typography.Text>
            </div>
            <Progress
              percent={percent}
              showInfo={false}
              size="small"
              status={isComplete ? 'success' : 'normal'}
              aria-label={counter}
            />
            {isComplete ? (
              <Typography.Text type="success">Усі поля заповнено</Typography.Text>
            ) : (
              <>
                <Typography.Text type="secondary">
                  Порожні місця лишаться порожніми в документі:
                </Typography.Text>
                <ul className={styles.unfilledList}>
                  {completeness.unfilled.map((name, index) => (
                    <li key={index} className={styles.unfilledItem}>
                      {name}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}

        <Button
          type="primary"
          htmlType="submit"
          size="large"
          block
          loading={busy !== null}
          disabled={
            computation.pending ||
            computation.error !== null ||
            (computation.preview?.issues.length ?? 0) > 0
          }
          aria-describedby={busy === 'APPLYING' ? `${id}-busy` : undefined}
        >
          Сформувати
        </Button>
        {busy === 'APPLYING' ? (
          <Typography.Text id={`${id}-busy`} type="secondary">
            Заповнення з операції…
          </Typography.Text>
        ) : null}
      </div>
    </Card>
  );
}
