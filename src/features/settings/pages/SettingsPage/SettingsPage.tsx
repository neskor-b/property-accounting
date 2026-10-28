import { Link } from '@tanstack/react-router';
import { Input, Tabs } from 'antd';
import { DocumentTypeSection } from '../../../document-types';
import { OperationTypeSection } from '../../../operation-types';
import { ReferenceSection, referenceCopy } from '../../../references';
import { ResponsiblePeopleSection } from '../../../responsible-people';
import { Page } from '../../../../renderer/lib/components';
import { settingsReferenceSections } from '../../model/settings-sections';
import { toSettingsTab } from '../../model/settings-tab';
import { useSettingsSearch } from '../../model/useSettingsSearch';

export function SettingsPage() {
  const {
    tab,
    query,
    pagination,
    operationTypeFilter,
    setOperationTypeFilter,
    enteredQuery,
    setEnteredQuery,
    selectTab,
  } = useSettingsSearch();

  // A person is searched by full name, the other lists by name: it is the only thing that identifies a record (§8).
  const searchLabel = tab === 'persons' ? 'Пошук за ПІБ' : 'Пошук за назвою';
  const searchField = (
    <Input.Search
      aria-label={searchLabel}
      type="search"
      allowClear
      placeholder={searchLabel}
      style={{ maxWidth: 400 }}
      value={enteredQuery}
      onChange={(event) => setEnteredQuery(event.target.value)}
    />
  );

  return (
    <Page
      title="Налаштування обліку"
      subtitle={
        'Тут можна змінювати назви, склад довідників, типи документів і операцій та їхні маршрути. ' +
        'П’ять механізмів руху й стану майна та правила залишку тут не редагуються: історичні залишки мають ' +
        'відтворюватися однаково завжди.'
      }
    >
      <Tabs
        tabPosition="left"
        activeKey={tab}
        onChange={(nextTab) => selectTab(toSettingsTab(nextTab))}
        items={[
          {
            key: 'operation-types',
            label: 'Типи операцій',
            children: (
              <OperationTypeSection
                query={query}
                filter={operationTypeFilter}
                onFilterChange={setOperationTypeFilter}
                pagination={pagination}
                searchField={searchField}
              />
            ),
          },
          {
            key: 'document-types',
            label: 'Типи документів',
            children: (
              <DocumentTypeSection
                query={query}
                pagination={pagination}
                searchField={searchField}
              />
            ),
          },
          ...settingsReferenceSections.map((section) => ({
            key: section.tab,
            label: referenceCopy[section.kind].tabLabel,
            // Persons carry requisites, so their tab is their own section, not a ReferenceSection.
            // See architecture.md, "Відповідальні особи з реквізитами — власна фіча, відмінювання — у `main`".
            children:
              section.kind === 'RESPONSIBLE_PERSON' ? (
                <ResponsiblePeopleSection
                  query={query}
                  pagination={pagination}
                  searchField={searchField}
                />
              ) : (
                <ReferenceSection
                  kind={section.kind}
                  query={query}
                  pagination={pagination}
                  searchField={searchField}
                  renderName={
                    section.kind === 'LOCATION'
                      ? (record) => (
                          <Link
                            to="/settings/locations/$locationId"
                            params={{ locationId: record.id }}
                          >
                            {record.name}
                          </Link>
                        )
                      : undefined
                  }
                />
              ),
          })),
        ]}
      />
    </Page>
  );
}
