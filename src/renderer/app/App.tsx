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
import { useEffect, useState } from 'react';
import ukUA from 'antd/locale/uk_UA';
import { InventoryCardPage, InventoryPage } from '../../features/inventory';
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

function routePath(): string {
  return window.location.pathname;
}

function inventoryRouteId(pathname: string): string | null {
  const inventoryRoute = /^\/inventory\/([^/]+)$/.exec(pathname);
  return inventoryRoute ? decodeURIComponent(inventoryRoute[1]) : null;
}

function useRendererRoute(): [string, (pathname: string) => void] {
  const [pathname, setPathname] = useState(routePath);
  useEffect(() => {
    const syncRouteFromBrowserHistory = () => setPathname(routePath());
    window.addEventListener('popstate', syncRouteFromBrowserHistory);
    return () => window.removeEventListener('popstate', syncRouteFromBrowserHistory);
  }, []);

  function navigate(path: string): void {
    window.history.pushState({}, '', path);
    setPathname(path);
  }

  return [pathname, navigate];
}

export function App() {
  const [queryClient] = useState(createRendererQueryClient);
  const [pathname, navigate] = useRendererRoute();
  const inventoryId = inventoryRouteId(pathname);
  const content = inventoryId ? (
    <InventoryCardPage inventoryId={inventoryId} />
  ) : pathname === '/inventory' ? (
    <InventoryPage openInventoryCard={(id) => navigate(`/inventory/${encodeURIComponent(id)}`)} />
  ) : (
    <section className="welcome-card" aria-labelledby="page-title">
      <Typography.Title id="page-title" level={1}>
        Облік майна
      </Typography.Title>
      <Typography.Paragraph>
        Керуйте майном, операціями та документами в одному місці.
      </Typography.Paragraph>
    </section>
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={ukUA} theme={appTheme}>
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
              selectedKeys={[pathname.startsWith('/inventory') ? 'inventory' : 'home']}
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
            {content}
          </Content>
        </Layout>
      </Layout>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
