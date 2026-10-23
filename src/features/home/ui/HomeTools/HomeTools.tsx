import { Button, Flex, Space, Typography } from 'antd';
import { CalendarOutlined, SwapOutlined, FileExcelOutlined, TagsOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
/** Opens existing tools without duplicating their forms on the dashboard. */
export function HomeTools() {
  return (
    <Flex vertical gap="middle">
      <Space wrap size="large">
        <Flex vertical gap="small">
          <Link to="/tools/inventory-as-of">
            <Button icon={<CalendarOutlined aria-hidden="true" />}>Залишки на дату</Button>
          </Link>
          <Typography.Text>Стан обліку на день</Typography.Text>
        </Flex>
        <Flex vertical gap="small">
          <Link to="/tools/turnover">
            <Button icon={<SwapOutlined aria-hidden="true" />}>Оборотна відомість</Button>
          </Link>
          <Typography.Text>Залишки й рух за період</Typography.Text>
        </Flex>
        <Flex vertical gap="small">
          <Link to="/tools/excel-reconcile">
            <Button icon={<FileExcelOutlined aria-hidden="true" />}>Звірка з Excel</Button>
          </Link>
          <Typography.Text>Порівняння відомості з обліком</Typography.Text>
        </Flex>
        <Flex vertical gap="small">
          <Link to="/tools/labels">
            <Button icon={<TagsOutlined aria-hidden="true" />}>Етикетки</Button>
          </Link>
          <Typography.Text>Підготовка маркування</Typography.Text>
        </Flex>
      </Space>
      <Link to="/tools">Усі інструменти</Link>
    </Flex>
  );
}
