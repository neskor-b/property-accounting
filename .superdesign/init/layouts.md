# Shared Layouts

## ApplicationShell

- Path: `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
- Purpose: persistent dark sidebar navigation and padded light workspace.

```tsx
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  ApartmentOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Layout, Menu } from 'antd';
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { documentsNavigationItem } from '../../../features/documents';
import { inventoryNavigationItem } from '../../../features/inventory';
import { operationsNavigationItem } from '../../../features/operations';
import type { NavigationItem } from '../../lib/navigation-item';
import styles from '../ApplicationShell.module.css';

const { Content, Sider } = Layout;
const navigationItems: readonly NavigationItem[] = [
  { key: 'home', label: 'Головна', path: '/' },
  inventoryNavigationItem,
  operationsNavigationItem,
  documentsNavigationItem,
  { key: 'references', label: 'Довідники', path: null },
  { key: 'data', label: 'Дані', path: null },
];
const navigationIcons: Record<string, ReactNode> = {
  home: <HomeOutlined aria-hidden="true" />,
  inventory: <InboxOutlined aria-hidden="true" />,
  operations: <SwapOutlined aria-hidden="true" />,
  documents: <FileTextOutlined aria-hidden="true" />,
  references: <ApartmentOutlined aria-hidden="true" />,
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
        onCollapse={setIsSiderCollapsed}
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
              if (item?.path == null || pathname === item.path) return;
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
```

```css
.shell {
  min-height: 100%;
}
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow-y: auto;
  box-shadow: 2px 0 12px rgb(30 49 68 / 12%);
}
.brand {
  height: 72px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px;
  color: #fff;
  font-size: 18px;
  font-weight: 650;
  transition: padding 0.2s;
}
.brand span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.brandCollapsed {
  justify-content: center;
  padding: 0;
  gap: 0;
  font-size: 20px;
}
.content {
  padding: 32px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
```
