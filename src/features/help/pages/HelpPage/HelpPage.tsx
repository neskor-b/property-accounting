import { Menu, type MenuProps } from 'antd';
import { Link, getRouteApi } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
import { helpChapters, findHelpTopic } from '../../model/help-chapters';
import { HelpTopicView } from '../../ui/HelpTopicView';
import { AboutApplication } from '../../ui/AboutApplication';
import styles from './HelpPage.module.css';

const helpRoute = getRouteApi('/help');

const menuItems: MenuProps['items'] = helpChapters.map((chapter) => ({
  type: 'group',
  key: chapter.id,
  label: chapter.title,
  children: chapter.topics.map((topic) => ({
    key: topic.id,
    label: (
      <Link to="/help" search={{ topic: topic.id }}>
        {topic.title}
      </Link>
    ),
  })),
}));

/** Displays task-oriented help and the application developer’s public profile. */
export function HelpPage() {
  const { topic: topicId } = helpRoute.useSearch();
  const topic = findHelpTopic(topicId);

  return (
    <Page
      title="Довідка"
      subtitle="Покрокові інструкції та приклади: оберіть розділ і потрібну дію"
      titleActions={<AboutApplication />}
    >
      <div className={styles.layout}>
        <nav className={styles.contents} aria-label="Зміст довідки">
          <Menu
            mode="inline"
            selectedKeys={[topic.id]}
            items={menuItems}
            style={{ borderInlineEnd: 0 }}
          />
        </nav>
        <HelpTopicView key={topic.id} topic={topic} />
      </div>
    </Page>
  );
}
