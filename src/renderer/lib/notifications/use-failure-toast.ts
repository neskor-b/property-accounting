import { App as AntdApp } from 'antd';
import { failureNotification } from '../invoke-accounting-api';

/**
 * Returns a curried failure handler for `.catch` and `catch` blocks. It shows
 * one error toast built by `failureNotification`: `message` is the title and
 * the public refusal, if any, becomes the description. A toast with the same
 * `key` replaces the previous one. Never throws.
 */
export function useFailureToast(): (message: string, key?: string) => (error: unknown) => void {
  const { notification } = AntdApp.useApp();
  return (message, key) => (error) => {
    notification.error({ key, ...failureNotification(error, message) });
  };
}
