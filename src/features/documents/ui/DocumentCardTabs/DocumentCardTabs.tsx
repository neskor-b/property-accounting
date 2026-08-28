import { Card, Tabs, theme } from 'antd';
import type { useDocumentCardQuery } from '../../api/document-api';
import { DocumentDetailsTab } from './DocumentDetailsTab';
import { DocumentLinksTab } from './DocumentLinksTab';
import { DocumentOperationsTab } from './DocumentOperationsTab';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentCardTabsProps {
  document: DocumentCardData;
}

export function DocumentCardTabs({ document }: DocumentCardTabsProps) {
  const { token } = theme.useToken();

  return (
    <Card
      variant="outlined"
      style={{ boxShadow: token.boxShadowTertiary }}
      styles={{ body: { paddingTop: 0 } }}
    >
      <Tabs
        defaultActiveKey="details"
        items={[
          {
            key: 'details',
            label: 'Реквізити',
            children: <DocumentDetailsTab document={document} />,
          },
          {
            key: 'documents',
            label: `Пов'язані документи (${document.linkedDocuments.length})`,
            children: <DocumentLinksTab document={document} />,
          },
          {
            key: 'operations',
            label: `Операції (${document.linkedOperations.length})`,
            children: <DocumentOperationsTab document={document} />,
          },
        ]}
      />
    </Card>
  );
}
