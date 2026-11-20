import { useState } from 'react';
import { Flex } from 'antd';
import { Page } from '../../../../renderer/lib/components';
import { BackupSection } from '../../ui/BackupSection';
import { DatabaseLocationSection } from '../../ui/DatabaseLocationSection';
import { FreshDatabaseSection } from '../../ui/FreshDatabaseSection';
import { MergeSection } from '../../ui/MergeSection';
import { IntegrityReportSection } from '../../ui/IntegrityReportSection';
import { ReplacementCompleteModal } from '../../ui/ReplacementCompleteModal';
import type { ReplacementOutcome } from '../../model/replacement-outcome';

export function DataPage() {
  const [checkRequested, setCheckRequested] = useState(false);
  const [replacementOutcome, setReplacementOutcome] = useState<ReplacementOutcome | null>(null);

  return (
    <Page
      title="Дані й резервні копії"
      subtitle="База даних, резервні копії, перевірка цілісності та відновлення робочого сховища"
    >
      <Flex vertical gap="large">
        <DatabaseLocationSection />
        <BackupSection onReplacementFinished={setReplacementOutcome} />
        <MergeSection />
        <IntegrityReportSection
          checkRequested={checkRequested}
          onCheckRequested={() => setCheckRequested(true)}
        />
        <FreshDatabaseSection onReplacementFinished={setReplacementOutcome} />
        {replacementOutcome && <ReplacementCompleteModal outcome={replacementOutcome} />}
      </Flex>
    </Page>
  );
}
