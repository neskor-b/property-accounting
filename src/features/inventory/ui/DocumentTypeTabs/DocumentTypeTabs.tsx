import { Tabs } from 'antd';
import { useDocumentTypes } from '../../../document-types';

const allTypesKey = 'ALL';

type DocumentTypeTabsProps = {
  readonly value: string | null;
  readonly onChange: (documentTypeId: string | null) => void;
};

// Tabs over the document field's dropdown: the list narrows to one type without typing. Retired
// types stay available, because documents of a retired type remain linked to inventory.
export function DocumentTypeTabs({ value, onChange }: DocumentTypeTabsProps) {
  const types = useDocumentTypes(true);
  if (!types.data || types.data.length === 0) {
    return null;
  }
  return (
    <Tabs
      size="small"
      aria-label="Тип документа"
      activeKey={value ?? allTypesKey}
      onChange={(key) => onChange(key === allTypesKey ? null : key)}
      tabBarStyle={{ margin: 0, padding: '0 12px' }}
      items={[
        { key: allTypesKey, label: 'Усі' },
        ...types.data.map((type) => ({ key: type.id, label: type.name })),
      ]}
    />
  );
}
