import { FileExcelOutlined } from '@ant-design/icons';
import { App as AntdApp, Button } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useExportedFileNotice } from '../../../../renderer/lib/use-exported-file-notice';
import type { HomeAnalyticsExportRequest } from '../../../../shared/home/contract';
import { useExportBalanceAnalyticsMutation, useOpenHomeExportMutation } from '../../api/home-api';

const exportFailureMessage = 'Не вдалося експортувати аналітику залишків';

/** Writes the analytics selection on screen to an Excel file and announces the result. */
export function AnalyticsExportButton({
  request,
  disabled,
}: {
  readonly request: HomeAnalyticsExportRequest;
  readonly disabled: boolean;
}) {
  const { notification } = AntdApp.useApp();
  const exportAnalytics = useExportBalanceAnalyticsMutation();
  const openExport = useOpenHomeExportMutation();
  const showExportedFile = useExportedFileNotice((filePath) => openExport.mutateAsync(filePath));

  async function exportSelection(): Promise<void> {
    try {
      const outcome = await exportAnalytics.mutateAsync(request);
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        showExportedFile({ title: 'Аналітику залишків експортовано', filePath: outcome.filePath });
      }
    } catch (error) {
      notification.error(failureNotification(error, exportFailureMessage));
    }
  }

  return (
    <Button
      icon={<FileExcelOutlined aria-hidden="true" />}
      loading={exportAnalytics.isPending}
      disabled={disabled}
      onClick={() => void exportSelection()}
    >
      Експортувати в Excel
    </Button>
  );
}
