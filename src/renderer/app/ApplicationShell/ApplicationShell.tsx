import type { ReactNode } from 'react';
import { useState } from 'react';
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
import { documentsNavigationItem } from '../../../features/documents';
import { inventoryNavigationItem } from '../../../features/inventory';
import { homeNavigationItem } from '../../../features/home';
import { operationsNavigationItem } from '../../../features/operations';
import { settingsNavigationItem } from '../../../features/settings';
import { dataNavigationItem } from '../../../features/data';
import type { NavigationItem } from '../../lib/navigation-item';
import styles from './ApplicationShell.module.css';

const { Content, Sider } = Layout;

// Published by features (`inventoryNavigationItem`, `documentsNavigationItem`) plus the sections
// the shell owns until a feature exists for them. `path: null` keeps a section visible but
// inert — see NavigationItem.
const navigationItems: readonly NavigationItem[] = [
  homeNavigationItem,
  inventoryNavigationItem,
  operationsNavigationItem,
  documentsNavigationItem,
  settingsNavigationItem,
  dataNavigationItem,
];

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

function selectedNavigationKey(pathname: string): string {
  const matches = navigationItems.filter(
    (item) =>
      item.path !== null &&
      item.path !== '/' &&
      (pathname === item.path || pathname.startsWith(`${item.path}/`)),
  );
  return matches.at(0)?.key ?? 'home';
}

const BD_NAME = 'AssetLedger';

export function ApplicationShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const selectedKey = selectedNavigationKey(pathname);
  const [isSiderCollapsed, setIsSiderCollapsed] = useState(false);
  return (
    <Layout className={styles.shell}>
      <Sider
        onCollapse={(collapsed) => setIsSiderCollapsed(collapsed)}
        collapsed={isSiderCollapsed}
        collapsible
        width={240}
        className={styles.sidebar}
      >
        <div
          className={isSiderCollapsed ? `${styles.brand} ${styles.brandCollapsed}` : styles.brand}
          aria-label="AssetLedger"
        >
          <InboxOutlined aria-hidden="true" />
          {!isSiderCollapsed && <span>{BD_NAME}</span>}
        </div>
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
      <Layout>
        <Content className={styles.content}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
