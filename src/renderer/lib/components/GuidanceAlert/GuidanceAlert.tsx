import { Alert } from 'antd';
import type { ReactNode } from 'react';

type GuidanceAlertProps = {
  readonly title: string;
  readonly action?: ReactNode;
};

/**
 * Пояснення стану цілого екрана або секції, з дією, якщо стан має вихід.
 * Той самий рід компонента, що вже наявний `AlertState` (помилка): фіксує
 * один вигляд пояснювального рядка, тому це повторювана композиція, а не
 * перейменування `Alert` (§6). Межа з `InfoHint`: одне речення про одне
 * поняття — підказка; більше речення або потрібна дія — цей компонент.
 */
export function GuidanceAlert({ title, action }: GuidanceAlertProps) {
  return <Alert type="info" showIcon title={title} action={action} />;
}
