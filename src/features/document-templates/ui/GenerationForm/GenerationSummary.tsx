import { Button, Card, Form, Input, Progress, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control, type FieldError } from 'react-hook-form';
import type { GenerationCompleteness } from '../../model/generation-completeness';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly titleError: FieldError | undefined;
  readonly completeness: GenerationCompleteness;
  readonly isGenerating: boolean;
};

export function GenerationSummary({ control, titleError, completeness, isGenerating }: Props) {
  const id = useId();
  const filled = completeness.total - completeness.unfilled.length;
  const percent = completeness.total === 0 ? 100 : Math.round((filled / completeness.total) * 100);
  const isComplete = completeness.unfilled.length === 0;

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
              <Typography.Text>Заповнено</Typography.Text>
              <Typography.Text type="secondary">
                {filled} з {completeness.total}
              </Typography.Text>
            </div>
            <Progress
              percent={percent}
              showInfo={false}
              size="small"
              status={isComplete ? 'success' : 'normal'}
              aria-label={`Заповнено ${filled} з ${completeness.total}`}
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

        <Button type="primary" htmlType="submit" size="large" block loading={isGenerating}>
          Сформувати
        </Button>
      </div>
    </Card>
  );
}
