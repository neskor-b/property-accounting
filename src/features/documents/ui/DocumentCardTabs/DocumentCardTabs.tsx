import { Card, Tabs, theme } from 'antd';
import type { useDocumentCardQuery } from '../../api/document-api';
import { toDocumentCardTab, type DocumentCardTab } from '../../model/document-card-search-params';
import { DocumentDetailsTab } from './DocumentDetailsTab';
import { DocumentLinksTab } from './DocumentLinksTab';
import { DocumentOperationsTab } from './DocumentOperationsTab';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentCardTabsProps {
  document: DocumentCardData;
  tab: DocumentCardTab;
  onTabChange: (tab: DocumentCardTab) => void;
}

export function DocumentCardTabs({ document, tab, onTabChange }: DocumentCardTabsProps) {
  const { token } = theme.useToken();

  return (
    <Card
      variant="outlined"
      style={{ boxShadow: token.boxShadowTertiary }}
      styles={{ body: { paddingTop: 0 } }}
    >
      <Tabs
        activeKey={tab}
        onChange={(nextTab) => onTabChange(toDocumentCardTab(nextTab))}
        items={[
          {
            key: 'details' satisfies DocumentCardTab,
            label: 'Реквізити',
            children: <DocumentDetailsTab document={document} />,
          },
          {
            key: 'documents' satisfies DocumentCardTab,
            label: `Пов'язані документи (${document.linkedDocuments.length})`,
            children: <DocumentLinksTab document={document} />,
          },
          {
            key: 'operations' satisfies DocumentCardTab,
            label: `Операції (${document.linkedOperations.length})`,
            children: <DocumentOperationsTab document={document} />,
          },
        ]}
      />
    </Card>
  );
}
