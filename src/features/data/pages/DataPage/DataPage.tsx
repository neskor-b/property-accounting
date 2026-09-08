import { useState } from 'react';
import { Flex } from 'antd';
import { PageTitle } from '../../../../renderer/lib/components/PageTitle';
import { BackupSection } from '../../ui/BackupSection';
import { DatabaseLocationSection } from '../../ui/DatabaseLocationSection';
import { FreshDatabaseSection } from '../../ui/FreshDatabaseSection';
import { IntegrityReportSection } from '../../ui/IntegrityReportSection';
import { ReplacementCompleteModal } from '../../ui/ReplacementCompleteModal';
import type { ReplacementOutcome } from '../../model/replacement-outcome';

export function DataPage() {
  const [checkRequested, setCheckRequested] = useState(false);
  const [replacementOutcome, setReplacementOutcome] = useState<ReplacementOutcome | null>(null);

  return (
    <Flex vertical gap="large">
      <PageTitle id="data-title">Дані й резервні копії</PageTitle>
      <DatabaseLocationSection />
      <BackupSection onReplacementFinished={setReplacementOutcome} />
      <IntegrityReportSection
        checkRequested={checkRequested}
        onCheckRequested={() => setCheckRequested(true)}
      />
      <FreshDatabaseSection onReplacementFinished={setReplacementOutcome} />
      {replacementOutcome && <ReplacementCompleteModal outcome={replacementOutcome} />}
    </Flex>
  );
}
