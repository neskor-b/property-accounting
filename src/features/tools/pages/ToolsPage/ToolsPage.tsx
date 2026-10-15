import {
  FileTextOutlined,
  HistoryOutlined,
  SafetyCertificateOutlined,
  TableOutlined,
} from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
import styles from './ToolsPage.module.css';

const tools = [
  {
    title: 'Документи з шаблонів',
    description: 'Створюйте документи за готовими шаблонами, заповнюючи зручну форму',
    to: '/tools/document-templates',
    icon: FileTextOutlined,
  },
  {
    title: 'Залишки на дату',
    description: 'Що було в особи чи на місці зберігання станом на обрану дату, з експортом у XLSX',
    to: '/tools/inventory-as-of',
    icon: HistoryOutlined,
  },
  {
    title: 'Оборотна відомість',
    description:
      'Залишок на початок, надійшло, вибуло й залишок на кінець за період для звітів бухгалтерії, з експортом у XLSX',
    to: '/tools/turnover',
    icon: TableOutlined,
  },
  {
    title: 'Перевірка даних',
    description:
      'Дрібні проблеми наповнення: картки без категорії чи ціни, схожі назви, особи без залишків, невикористані записи довідників',
    to: '/tools/data-quality',
    icon: SafetyCertificateOutlined,
  },
] as const;

export function ToolsPage() {
  return (
    <Page title="Інструменти" subtitle="Додаткові можливості для щоденної роботи">
      <div className={styles.catalog}>
        {tools.map((tool) => {
          const Icon = tool.icon;

          return (
            <Link key={tool.to} to={tool.to} className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.icon}>
                  <Icon aria-hidden="true" />
                </span>
              </div>
              <h2 className={styles.title}>{tool.title}</h2>
              <p className={styles.description}>{tool.description}</p>
            </Link>
          );
        })}
      </div>
    </Page>
  );
}
