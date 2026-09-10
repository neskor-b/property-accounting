import type { ReactNode } from 'react';
import {
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SettingOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Layout, Menu, type MenuProps } from 'antd';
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
const primaryNavigationItems: readonly NavigationItem[] = [
  homeNavigationItem,
  inventoryNavigationItem,
  operationsNavigationItem,
  documentsNavigationItem,
];

const utilityNavigationItems: readonly NavigationItem[] = [
  settingsNavigationItem,
  dataNavigationItem,
];

const navigationItems = [...primaryNavigationItems, ...utilityNavigationItems];

// Presentation the shell owns: an icon is not knowledge about a feature.
const navigationIcons: Record<string, ReactNode> = {
  home: <HomeOutlined aria-hidden="true" />,
  inventory: <InboxOutlined aria-hidden="true" />,
  operations: <SwapOutlined aria-hidden="true" />,
  documents: <FileTextOutlined aria-hidden="true" />,
  settings: <SettingOutlined aria-hidden="true" />,
  data: <DatabaseOutlined aria-hidden="true" />,
};

function menuItems(items: readonly NavigationItem[]) {
  return items.map((item) => ({
    key: item.key,
    icon: navigationIcons[item.key],
    label: item.label,
  }));
}

function selectedNavigationKey(pathname: string): string {
  const matches = navigationItems.filter(
    (item) =>
      item.path !== null &&
      item.path !== '/' &&
      (pathname === item.path || pathname.startsWith(`${item.path}/`)),
  );
  return matches.at(0)?.key ?? 'home';
}

export function ApplicationShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const selectedKey = selectedNavigationKey(pathname);

  const handleNavigationClick: NonNullable<MenuProps['onClick']> = ({ key }) => {
    const item = navigationItems.find((candidate) => candidate.key === key);
    if (item?.path == null) return;
    // Already on this exact screen (not merely a sibling within its section, e.g. an
    // inventory card): skip navigating so the mounted screen keeps its own state (the
    // inventory list's filter and page) untouched — a route push to the same screen
    // would otherwise force its default search onto it. From anywhere else in the
    // section, navigating with the item's own path resets to that screen's defaults.
    if (pathname === item.path) return;
    navigate({ to: item.path });
  };

  return (
    <Layout className={styles.shell}>
      <Sider width={240} className={styles.sidebar}>
        <div className={styles.sidebarChrome} aria-hidden="true" />
        <div className={styles.navigation}>
          <nav aria-label="Основна навігація">
            <div className={styles.navigationLabel}>Облік</div>
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[selectedKey]}
              items={menuItems(primaryNavigationItems)}
              onClick={handleNavigationClick}
            />
          </nav>
          <nav className={styles.utilityNavigation} aria-label="Службова навігація">
            <div className={styles.navigationLabel}>Система</div>
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[selectedKey]}
              items={menuItems(utilityNavigationItems)}
              onClick={handleNavigationClick}
            />
          </nav>
        </div>
      </Sider>
      <Layout className={styles.workspace}>
        <div className={styles.contentChrome} aria-hidden="true" />
        <Content className={styles.content}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
