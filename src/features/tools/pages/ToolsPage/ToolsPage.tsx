import { Card } from 'antd';
import { Link } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
import styles from './ToolsPage.module.css';

const tools = [
  {
    title: 'Документи з шаблонів',
    description: 'Розмітьте свій документ один раз — і формуйте нові, заповнюючи форму',
    to: '/tools/document-templates',
  },
] as const;

export function ToolsPage() {
  return (
    <Page title="Інструменти" subtitle="Додаткові можливості для роботи з документами">
      <div className={styles.catalog}>
        {tools.map((tool) => (
          <Card key={tool.to} title={tool.title}>
            <p>{tool.description}</p>
            <Link to={tool.to}>Відкрити {tool.title.toLowerCase()}</Link>
          </Card>
        ))}
      </div>
    </Page>
  );
}
