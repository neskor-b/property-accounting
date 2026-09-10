import { getRouteApi } from '@tanstack/react-router';
import { Tabs } from 'antd';
import { DocumentTypeSection } from '../../../document-types';
import { OperationTypeSection } from '../../../operation-types';
import { ReferenceSection, referenceCopy } from '../../../references';
import { GuidanceAlert, PageTitle } from '../../../../renderer/lib/components';
import { settingsReferenceSections } from '../../model/settings-sections';
import { toSettingsTab } from '../../model/settings-tab';
import styles from './SettingsPage.module.css';

const settingsRoute = getRouteApi('/settings');

export function SettingsPage() {
  const { tab } = settingsRoute.useSearch();
  const navigate = settingsRoute.useNavigate();

  return (
    <section aria-labelledby="settings-title">
      {/* Landing-екран цього розділу шапки (§6 renderer.md): назад повертатися нема куди. */}
      <PageTitle id="settings-title">Налаштування обліку</PageTitle>

      <div className={styles.guidance}>
        <GuidanceAlert
          title={
            'Тут можна змінювати назви, склад довідників, типи документів і операцій та їхні ' +
            'маршрути. Три примітиви руху та правила залишку тут не редагуються: історичні ' +
            'залишки мають відтворюватися однаково завжди.'
          }
        />
      </div>

      <Tabs
        tabPosition="left"
        activeKey={tab}
        onChange={(nextTab) =>
          navigate({ search: (current) => ({ ...current, tab: toSettingsTab(nextTab) }) })
        }
        items={[
          {
            key: 'operation-types',
            label: 'Типи операцій',
            children: <OperationTypeSection />,
          },
          {
            key: 'document-types',
            label: 'Типи документів',
            children: <DocumentTypeSection />,
          },
          ...settingsReferenceSections.map((section) => ({
            key: section.tab,
            label: referenceCopy[section.kind].tabLabel,
            children: <ReferenceSection kind={section.kind} />,
          })),
        ]}
      />
    </section>
  );
}
