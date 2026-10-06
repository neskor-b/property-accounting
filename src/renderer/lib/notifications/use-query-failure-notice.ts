import { App as AntdApp } from 'antd';
import { useEffect } from 'react';
import { failureNotification } from '../invoke-accounting-api';

/**
 * Shows an error toast when `error` becomes non-null. A toast with the same
 * `key` replaces the previous one, so a refetch that fails again does not
 * stack toasts. Call it once per query.
 */
export function useQueryFailureNotice(
  error: Error | null,
  notice: { readonly key: string; readonly message: string },
): void {
  const { notification } = AntdApp.useApp();
  const { key, message } = notice;

  // Syncs a query failure with the notification system, which lives outside React.
  useEffect(() => {
    if (error) {
      notification.error({ key, ...failureNotification(error, message) });
    }
  }, [notification, error, key, message]);
}
