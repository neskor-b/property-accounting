import { Alert, Button, Flex, Modal, Typography } from 'antd';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useRelaunchMutation } from '../../api/data-api';
import type { ReplacementOutcome } from '../../model/replacement-outcome';

type ReplacementCompleteModalProps = {
  readonly outcome: ReplacementOutcome;
};

/**
 * Після заміни зʼєднання з базою закрите, тож будь-який інший екран показав би
 * технічну відмову. Вікно не закривається й лишає рівно один вихід — перезапуск.
 */
export function ReplacementCompleteModal({ outcome }: ReplacementCompleteModalProps) {
  const toastFailure = useFailureToast();
  const relaunch = useRelaunchMutation();

  return (
    <Modal
      open
      closable={false}
      maskClosable={false}
      keyboard={false}
      title={outcome.kind === 'REPLACED' ? 'Робочу базу замінено' : 'Заміну не виконано'}
      footer={
        <Button
          type="primary"
          loading={relaunch.isPending}
          onClick={() =>
            void relaunch
              .mutateAsync()
              .catch(toastFailure('Не вдалося перезапустити застосунок'))
          }
        >
          Перезапустити
        </Button>
      }
    >
      <Flex vertical gap="small">
        {outcome.kind === 'REPLACED' ? (
          <>
            <Typography.Paragraph style={{ marginBottom: 0 }}>
              Застосунок працюватиме з новою базою після перезапуску. До того часу дані на
              екранах застарілі.
            </Typography.Paragraph>
            {outcome.emergencyCopy ? (
              <>
                <Typography.Paragraph style={{ marginBottom: 0 }}>
                  Копія попередньої бази:{' '}
                  <Typography.Text code>{outcome.emergencyCopy.path}</Typography.Text>
                </Typography.Paragraph>
                {outcome.emergencyCopy.structure === 'CORRUPT' && (
                  <Alert
                    type="warning"
                    showIcon
                    title="Копію створено з пошкодженої бази"
                    description="Копія зберігає стан, який був до заміни, разом із виявленими пошкодженнями."
                  />
                )}
              </>
            ) : (
              <Typography.Paragraph style={{ marginBottom: 0 }}>
                Резервну копію попередньої бази не створювали.
              </Typography.Paragraph>
            )}
          </>
        ) : (
          <Typography.Paragraph style={{ marginBottom: 0 }}>
            {outcome.message}
          </Typography.Paragraph>
        )}
      </Flex>
    </Modal>
  );
}
