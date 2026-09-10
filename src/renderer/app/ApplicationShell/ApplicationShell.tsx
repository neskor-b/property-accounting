import type { ReactNode } from 'react';
import {
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SettingOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Layout, Menu } from 'antd';
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { navigationItems, selectedNavigationKey } from '../navigation-items';
import { WindowChrome } from '../WindowChrome';
import styles from './ApplicationShell.module.css';

const { Content, Sider } = Layout;

// Presentation the shell owns: an icon is not knowledge about a feature.
const navigationIcons: Record<string, ReactNode> = {
  home: <HomeOutlined aria-hidden="true" />,
  inventory: <InboxOutlined aria-hidden="true" />,
  operations: <SwapOutlined aria-hidden="true" />,
  documents: <FileTextOutlined aria-hidden="true" />,
  settings: <SettingOutlined aria-hidden="true" />,
  data: <DatabaseOutlined aria-hidden="true" />,
};

const menuItems = navigationItems.map((item) => ({
  key: item.key,
  icon: navigationIcons[item.key],
  label: item.label,
}));

export function ApplicationShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const sectionKey = useRouterState({
    select: (state) => state.matches.at(-1)?.staticData.sectionKey,
  });
  const navigate = useNavigate();
  const selectedKey = selectedNavigationKey(pathname, sectionKey);

  return (
    <Layout className={styles.shell}>
      <Sider width={240} className={styles.sidebar}>
        <div className={styles.sidebarChrome} aria-hidden="true" />
        <nav aria-label="Основна навігація">
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            items={menuItems}
            onClick={({ key }) => {
              const item = navigationItems.find((candidate) => candidate.key === key);
              if (item?.path == null) return;
              // Already on this exact screen (not merely a sibling within its section, e.g. an
              // inventory card): skip navigating so the mounted screen keeps its own state (the
              // inventory list's filter and page) untouched — a route push to the same screen
              // would otherwise force its default search onto it. From anywhere else in the
              // section, navigating with the item's own path resets to that screen's defaults.
              if (pathname === item.path) return;
              navigate({ to: item.path });
            }}
          />
        </nav>
      </Sider>
      <Layout className={styles.workspace}>
        <WindowChrome />
        <Content className={styles.content}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
