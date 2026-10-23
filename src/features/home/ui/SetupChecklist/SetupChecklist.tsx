import { Card, Flex, Steps, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { SetupProgressDto, SetupStepId } from '../../../../shared/home/contract';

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

/** Configuration dependencies stay visible until all required catalogs are ready. */
export function SetupChecklist({ progress }: SetupChecklistProps) {
  const remaining = progress.steps.filter((step) => !step.done).length;

  return (
    <Card title="Налаштуйте облік">
      <Flex vertical gap="middle">
        <Typography.Text>
          Лишилось кроків: {remaining} із {progress.steps.length}.
        </Typography.Text>
        <Steps
          orientation="vertical"
          items={progress.steps.map((step) => ({
            title: stepCopy[step.id].title,
            status: step.done ? 'finish' : 'wait',
            content: (
              <Flex vertical gap="small">
                <Typography.Text>{stepCopy[step.id].hint}</Typography.Text>
                {!step.done && (
                  <Link to="/settings" search={{ tab: stepCopy[step.id].tab }}>
                    Перейти
                  </Link>
                )}
              </Flex>
            ),
          }))}
        />
      </Flex>
    </Card>
  );
}
