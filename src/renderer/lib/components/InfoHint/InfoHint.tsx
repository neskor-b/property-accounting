import { Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';

type InfoHintProps = {
  readonly text: string;
};

/**
 * Пояснення одного поняття поруч із міткою поля або заголовком секції. Не
 * обгортка заради перейменування (§6): фіксує один вигляд підказки на весь
 * застосунок і робить іконку доступною з клавіатури — інакше кожне місце
 * вирішувало б це саме й по-різному. Де її дозволено ставити — §6c.
 */
export function InfoHint({ text }: InfoHintProps) {
  return (
    <Tooltip title={text} trigger={['hover', 'focus']}>
      {/* Іконка несе зміст, тому не aria-hidden (§10): підказка доступна і мишею,
          і з клавіатури, і зчитувачем екрана — тим самим текстом. */}
      <InfoCircleOutlined
        tabIndex={0}
        aria-label={text}
        style={{ color: 'var(--ant-color-text-tertiary)' }}
      />
    </Tooltip>
  );
}
