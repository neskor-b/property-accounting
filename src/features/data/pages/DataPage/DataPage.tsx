import { useState } from 'react';
import { Flex } from 'antd';
import { PageTitle } from '../../../../renderer/lib/components/PageTitle';
import { BackupSection } from '../../ui/BackupSection';
import { DatabaseLocationSection } from '../../ui/DatabaseLocationSection';
import { IntegrityReportSection } from '../../ui/IntegrityReportSection';

export function DataPage() {
  const [checkRequested, setCheckRequested] = useState(false);

  return (
    <Flex vertical gap="large">
      <PageTitle id="data-title">Дані й резервні копії</PageTitle>
      <DatabaseLocationSection />
      <BackupSection />
      <IntegrityReportSection
        checkRequested={checkRequested}
        onCheckRequested={() => setCheckRequested(true)}
      />
    </Flex>
  );
}
