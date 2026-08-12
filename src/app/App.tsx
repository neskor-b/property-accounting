import {
  ApartmentOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HomeOutlined,
  InboxOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { ConfigProvider, Layout, Menu, Typography } from 'antd';
import ukUA from 'antd/locale/uk_UA';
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

export function App() {
  return (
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
              defaultSelectedKeys={['home']}
              items={navigationItems}
            />
          </nav>
        </Sider>
        <Layout>
          <Header className="app-header">
            <Typography.Text type="secondary">Локальна база даних</Typography.Text>
          </Header>
          <Content className="app-content">
            <section className="welcome-card" aria-labelledby="page-title">
              <Typography.Title id="page-title" level={1}>
                Облік майна
              </Typography.Title>
              <Typography.Paragraph>
                Керуйте майном, операціями та документами в одному місці.
              </Typography.Paragraph>
            </section>
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
