import { Flex, Typography } from 'antd';
import { CheckCircleFilled, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import type { SetupProgressDto, SetupStepId } from '../../../../shared/home/contract';

import styles from './SetupChecklist.module.css';

type SetupStepCopy = {
  readonly title: string;
  readonly hint: string;
  // The literals match the `/settings` tabs; the router types `search` from the route itself.
  readonly tab: 'statuses' | 'document-types' | 'operation-types' | 'locations';
};

// The backend (`resolveSetupProgress`) orders the steps; this is only the copy for each.
const stepCopy: Readonly<Record<SetupStepId, SetupStepCopy>> = {
  statuses: {
    title: 'Заведіть статуси документів',
    hint: 'Кроки, якими проходить документ: оформлено, передано, закрито — назви ваші.',
    tab: 'statuses',
  },
  'document-types': {
    title: 'Створіть типи документів',
    hint: 'Кожен тип має власний маршрут статусів, тому статуси заводяться першими.',
    tab: 'document-types',
  },
  'operation-types': {
    title: 'Створіть типи операцій',
    hint: 'Тип операції визначає напрям руху й те, який документ буде підставою.',
    tab: 'operation-types',
  },
  locations: {
    title: 'Додайте місця зберігання',
    hint: 'Залишок завжди лежить у якомусь місці — без жодного місця операція неможлива.',
    tab: 'locations',
  },
};

type SetupChecklistProps = {
  readonly progress: SetupProgressDto;
};

export function SetupChecklist({ progress }: SetupChecklistProps) {
  const remaining = progress.steps.filter((step) => !step.done).length;

  return (
    <section aria-labelledby="setup-checklist-title" className={styles.checklist}>
      <div className={styles.heading}>
        <Typography.Title id="setup-checklist-title" level={4} className={styles.title}>
          Налаштуйте облік
        </Typography.Title>
        <Typography.Text type="secondary">
          Застосунок не постачає готових типів і статусів — заведіть свої. Лишилось кроків:{' '}
          {remaining} із {progress.steps.length}.
        </Typography.Text>
      </div>

      <ol className={styles.steps}>
        {progress.steps.map((step) => {
          const copy = stepCopy[step.id];
          return (
            <li key={step.id} className={styles.step}>
              <span className={styles.marker} aria-hidden="true">
                {step.done ? <CheckCircleFilled className={styles.doneIcon} /> : null}
              </span>
              <Flex vertical gap={2} className={styles.stepBody}>
                <Flex align="center" gap="small" wrap>
                  <Typography.Text delete={step.done} strong={!step.done}>
                    {copy.title}
                  </Typography.Text>
                  {step.done ? <Typography.Text type="success">Готово</Typography.Text> : null}
                </Flex>
                <Typography.Text type="secondary">{copy.hint}</Typography.Text>
              </Flex>
              {step.done ? null : (
                <Link to="/settings" search={{ tab: copy.tab }} className={styles.stepAction}>
                  Перейти <RightOutlined aria-hidden="true" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
