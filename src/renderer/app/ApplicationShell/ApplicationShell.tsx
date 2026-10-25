import { useState, type ReactNode, type UIEvent } from 'react';
import {
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  SettingOutlined,
  SwapOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { Button, Layout, Menu, type MenuProps } from 'antd';
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import type { NavigationItem } from '../../lib/navigation-item';
import {
  navigationItems,
  primaryNavigationItems,
  selectedNavigationKey,
  utilityNavigationItems,
} from '../navigation-items';
import { WindowChrome } from '../WindowChrome';
import styles from './ApplicationShell.module.css';

const { Content, Sider } = Layout;

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'sidebar.collapsed';
const SIDEBAR_NAVIGATION_ID = 'sidebar-navigation';
const HEADER_SHADOW_SHOW_THRESHOLD_PX = 4;
const HEADER_SHADOW_HIDE_THRESHOLD_PX = 1;

function readStoredSidebarCollapsed(): boolean {
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
}

// Presentation the shell owns: an icon is not knowledge about a feature.
const navigationIcons: Record<string, ReactNode> = {
  home: <HomeOutlined aria-hidden="true" />,
  inventory: <InboxOutlined aria-hidden="true" />,
  operations: <SwapOutlined aria-hidden="true" />,
  documents: <FileTextOutlined aria-hidden="true" />,
  tools: <ToolOutlined aria-hidden="true" />,
  settings: <SettingOutlined aria-hidden="true" />,
  data: <DatabaseOutlined aria-hidden="true" />,
  help: <QuestionCircleOutlined aria-hidden="true" />,
};

function menuItems(items: readonly NavigationItem[]) {
  return items.map((item) => ({
    key: item.key,
    icon: navigationIcons[item.key],
    label: item.label,
  }));
}

export function ApplicationShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const sectionKey = useRouterState({
    select: (state) => state.matches.at(-1)?.staticData.sectionKey,
  });
  const navigate = useNavigate();
  const selectedKey = selectedNavigationKey(pathname, sectionKey);
  const [collapsed, setCollapsed] = useState(readStoredSidebarCollapsed);
  const [isContentScrolled, setIsContentScrolled] = useState(false);

  function toggleSidebarCollapsed(): void {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
  }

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

  function handleContentScroll(event: UIEvent<HTMLElement>): void {
    const { scrollTop } = event.currentTarget;
    setIsContentScrolled((currentIsScrolled) => {
      if (currentIsScrolled) return scrollTop > HEADER_SHADOW_HIDE_THRESHOLD_PX;
      return scrollTop >= HEADER_SHADOW_SHOW_THRESHOLD_PX;
    });
  }

  return (
    <Layout className={styles.shell}>
      <Sider
        width={240}
        collapsible
        collapsed={collapsed}
        trigger={null}
        className={styles.sidebar}
      >
        <div className={styles.sidebarContent}>
          <div className={styles.sidebarChrome} aria-hidden="true" />
          <div id={SIDEBAR_NAVIGATION_ID} className={styles.navigation}>
            <nav aria-label="Основна навігація">
              {!collapsed && <div className={styles.navigationLabel}>Облік</div>}
              <Menu
                theme="dark"
                mode="inline"
                selectedKeys={[selectedKey]}
                items={menuItems(primaryNavigationItems)}
                onClick={handleNavigationClick}
              />
            </nav>
            <nav className={styles.utilityNavigation} aria-label="Службова навігація">
              {!collapsed && <div className={styles.navigationLabel}>Система</div>}
              <Menu
                theme="dark"
                mode="inline"
                selectedKeys={[selectedKey]}
                items={menuItems(utilityNavigationItems)}
                onClick={handleNavigationClick}
              />
            </nav>
          </div>
          <Button
            type="text"
            block
            className={styles.collapseTrigger}
            aria-label={collapsed ? 'Розгорнути меню' : 'Згорнути меню'}
            aria-expanded={!collapsed}
            aria-controls={SIDEBAR_NAVIGATION_ID}
            icon={
              collapsed ? (
                <MenuUnfoldOutlined aria-hidden="true" />
              ) : (
                <MenuFoldOutlined aria-hidden="true" />
              )
            }
            onClick={toggleSidebarCollapsed}
          />
        </div>
      </Sider>
      <Layout className={styles.workspace}>
        <WindowChrome />
        <Content
          className={styles.content}
          data-scrolled={isContentScrolled ? 'true' : undefined}
          onScroll={handleContentScroll}
        >
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
