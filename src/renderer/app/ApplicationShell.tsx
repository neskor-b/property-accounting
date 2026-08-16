import {
  ApartmentOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Layout, Menu, Typography } from 'antd';
import { Outlet, useLocation, useNavigate } from '@tanstack/react-router';

const { Header, Content, Sider } = Layout;

const navigationItems = [
  { key: 'home', icon: <HomeOutlined />, label: 'Головна' },
  { key: 'inventory', icon: <InboxOutlined />, label: 'Майно' },
  { key: 'operations', icon: <SwapOutlined />, label: 'Операції' },
  { key: 'documents', icon: <FileTextOutlined />, label: 'Документи' },
  { key: 'references', icon: <ApartmentOutlined />, label: 'Довідники' },
  { key: 'data', icon: <DatabaseOutlined />, label: 'Дані' },
];

export function ApplicationShell() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <Layout className="app-shell">
        <Sider width={240} className="app-sidebar">
          <div className="app-brand" aria-label="Облік майна">
            <InboxOutlined aria-hidden="true" />
            <span>Облік майна</span>
          </div>
          <nav aria-label="Основна навігація">
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[location.pathname.startsWith('/inventory') ? 'inventory' : 'home']}
              items={navigationItems}
              onClick={({ key }) => {
                // Already viewing the list: skip navigating so the mounted InventoryPage
                // keeps its filter and page untouched — a route push to the same path would
                // otherwise force a fresh `{ query: '', page: 1 }` search onto an active filter.
                if (key === 'inventory' && location.pathname !== '/inventory') {
                  navigate({ to: '/inventory', search: { query: '', page: 1 } });
                }
              }}
            />
          </nav>
        </Sider>
        <Layout>
          <Header className="app-header">
            <Typography.Text type="secondary">Локальна база даних</Typography.Text>
          </Header>
          <Content className="app-content">
            <Outlet />
          </Content>
        </Layout>
      </Layout>
  );
}
