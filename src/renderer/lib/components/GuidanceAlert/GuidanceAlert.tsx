import { Alert } from 'antd';
import type { ReactNode } from 'react';

type GuidanceAlertProps = {
  readonly title: string;
  readonly action?: ReactNode;
};

/**
 * Explains the state of a whole screen or section, with `action` when the state has a way out.
 * One sentence about one concept is an `InfoHint` instead.
 */
export function GuidanceAlert({ title, action }: GuidanceAlertProps) {
  return <Alert type="info" showIcon title={title} action={action} />;
}
