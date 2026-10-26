import { App as AntdApp, Button } from 'antd';
import { failureNotification } from './invoke-accounting-api';

const openFailureMessage = 'Не вдалося відкрити файл';

/**
 * Returns the function that tells the clerk a spreadsheet was written: a success notification
 * with the file path and a «Відкрити» button that calls `open`. A failed `open` becomes an error
 * notification; a successful one dismisses the notice. Notices are keyed by path, so exports
 * accumulate and each is dismissed by its own button. A cancelled save dialog is not an export:
 * the caller shows nothing for it.
 */
export function useExportedFileNotice(open: (filePath: string) => Promise<unknown>) {
  const { notification } = AntdApp.useApp();

  /** Opens the file itself; if the system has nothing to open it with, shows it in the folder, and that is also a success. */
  async function openExportedFile(filePath: string, key: string): Promise<void> {
    try {
      await open(filePath);
      notification.destroy(key);
    } catch (error) {
      notification.error(failureNotification(error, openFailureMessage));
    }
  }

  return function showExportedFile(input: {
    readonly title: string;
    readonly filePath: string;
    readonly detail?: string;
  }): void {
    const key = `export:${input.filePath}`;
    notification.success({
      key,
      message: input.title,
      description: input.detail ? `${input.filePath} · ${input.detail}` : input.filePath,
      btn: (
        <Button
          size="small"
          type="primary"
          onClick={() => void openExportedFile(input.filePath, key)}
        >
          Відкрити
        </Button>
      ),
    });
  };
}
