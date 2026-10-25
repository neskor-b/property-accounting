import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { Button, Typography } from 'antd';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { navigationItems, selectedNavigationKey } from '../navigation-items';
import { BackupReminderBadge } from '../../../features/data';
import { useHistoryPosition } from './use-history-position';
import styles from './WindowChrome.module.css';

export function WindowChrome() {
  const router = useRouter();
  const { canGoBack, canGoForward } = useHistoryPosition();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const screenLabel = useRouterState({
    select: (state) => state.matches.at(-1)?.staticData.screenLabel,
  });
  const sectionKey = useRouterState({
    select: (state) => state.matches.at(-1)?.staticData.sectionKey,
  });

  const sectionLabel =
    navigationItems.find((item) => item.key === selectedNavigationKey(pathname, sectionKey))
      ?.label ?? '';

  return (
    <div className={styles.chrome}>
      <nav className={styles.controls} aria-label="Навігація історією">
        <Button
          type="text"
          size="small"
          aria-label="Назад по історії"
          disabled={!canGoBack}
          icon={<ArrowLeftOutlined aria-hidden="true" />}
          onClick={() => router.history.back()}
        />
        <Button
          type="text"
          size="small"
          aria-label="Вперед по історії"
          disabled={!canGoForward}
          icon={<ArrowRightOutlined aria-hidden="true" />}
          onClick={() => router.history.forward()}
        />
      </nav>
      <Typography.Text type="secondary" className={styles.location} ellipsis>
        {screenLabel === undefined ? sectionLabel : `${sectionLabel} · ${screenLabel}`}
      </Typography.Text>
      <BackupReminderBadge />
    </div>
  );
}
