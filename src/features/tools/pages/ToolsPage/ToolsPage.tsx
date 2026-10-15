import {
  DiffOutlined,
  FileTextOutlined,
  HistoryOutlined,
  ImportOutlined,
  QrcodeOutlined,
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
      'Залишок на початок, надійшло, вибуло й залишок на кінець за період з експортом у XLSX',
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
  {
    title: 'Етикетки',
    description:
      'PDF-аркуш з QR-кодом або штрихкодом для наклеювання на майно; у QR можна закодувати обрані реквізити картки',
    to: '/tools/labels',
    icon: QrcodeOutlined,
  },
  {
    title: 'Звірка з відомістю',
    description:
      'Порівняйте зовнішню відомість Excel з обліком: що збігається, де різниця, які номери лише у файлі',
    to: '/tools/excel-reconcile',
    icon: DiffOutlined,
  },
  {
    title: 'Імпорт з Excel',
    description:
      'Створіть картки й надходження з таблиці довільної форми: співставлення колонок, звірка й узгодження проблем перед записом',
    to: '/tools/excel-import',
    icon: ImportOutlined,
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
