import {
  ApartmentOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { ConfigProvider, Layout, Menu, Typography } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ukUA from 'antd/locale/uk_UA';
import { RendererRoutes } from './RendererRoutes';
import { appTheme } from './theme';

const { Header, Content, Sider } = Layout;

const navigationItems = [
  { key: 'home', icon: <HomeOutlined />, label: 'Головна' },
  { key: 'inventory', icon: <InboxOutlined />, label: 'Майно' },
  { key: 'operations', icon: <SwapOutlined />, label: 'Операції' },
  { key: 'documents', icon: <FileTextOutlined />, label: 'Документи' },
  { key: 'references', icon: <ApartmentOutlined />, label: 'Довідники' },
  { key: 'data', icon: <DatabaseOutlined />, label: 'Дані' },
];

function createRendererQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
}

export function App() {
  const [queryClient] = useState(createRendererQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={ukUA} theme={appTheme}>
        <ApplicationShell />
      </ConfigProvider>
    </QueryClientProvider>
  );
}

function ApplicationShell() {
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
                if (key === 'inventory') {
                  navigate('/inventory');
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
            <RendererRoutes />
          </Content>
        </Layout>
      </Layout>
  );
}
