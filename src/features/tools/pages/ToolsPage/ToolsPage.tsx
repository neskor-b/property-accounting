import { FileTextOutlined } from '@ant-design/icons';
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
] as const;

export function ToolsPage() {
  return (
    <Page title="Інструменти" subtitle="Додаткові можливості для роботи з документами">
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
