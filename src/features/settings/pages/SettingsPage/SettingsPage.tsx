import { getRouteApi } from '@tanstack/react-router';
import { Tabs } from 'antd';
import { DocumentTypeSection } from '../../../document-types';
import { OperationTypeSection } from '../../../operation-types';
import { ReferenceSection, referenceCopy } from '../../../references';
import { ResponsiblePeopleSection } from '../../../responsible-people';
import { Page } from '../../../../renderer/lib/components';
import { settingsReferenceSections } from '../../model/settings-sections';
import { toSettingsTab } from '../../model/settings-tab';

const settingsRoute = getRouteApi('/settings');

export function SettingsPage() {
  const { tab } = settingsRoute.useSearch();
  const navigate = settingsRoute.useNavigate();

  return (
    // Landing-екран цього розділу шапки (§6d renderer.md): назад повертатися нема куди.
    <Page
      title="Налаштування обліку"
      subtitle={
        'Тут можна змінювати назви, склад довідників, типи документів і операцій та їхні маршрути. ' +
        'Три примітиви руху та правила залишку тут не редагуються: історичні залишки мають ' +
        'відтворюватися однаково завжди.'
      }
    >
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
            // Особи мають реквізити, тож вкладка не ReferenceSection, а власна секція (рішення 47).
            children: section.kind === 'RESPONSIBLE_PERSON' ? <ResponsiblePeopleSection /> : <ReferenceSection kind={section.kind} />,
          })),
        ]}
      />
    </Page>
  );
}
