import { Typography } from 'antd';
import type { ReactElement, ReactNode } from 'react';
import styles from './DangerZone.module.css';

type DangerZoneProps = {
  /** Names the destructive action, e.g. «Видалення документа». */
  readonly title: string;
  /** Explains what the action changes or why it is unavailable now. */
  readonly description: ReactNode;
  /** The destructive control itself — usually a danger button behind a confirmation. */
  readonly action: ReactNode;
};

/**
 * The closing band of a card that holds its one irreversible action, separated from the card's
 * body so every card presents deletion the same way.
 */
export function DangerZone({ title, description, action }: DangerZoneProps): ReactElement {
  return (
    <div className={styles.dangerZone}>
      <div className={styles.dangerCopy}>
        <Typography.Text strong>{title}</Typography.Text>
        <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
          {description}
        </Typography.Paragraph>
      </div>
      {action}
    </div>
  );
}
