import { Button, Modal, Space, Typography } from 'antd';
import type { TemplateMarkupIssueDto } from '../../../../shared/ipc/result';
import { MarkupHelp } from '../MarkupHelp';

export function MarkupErrorsModal({
  issues,
  onClose,
}: {
  readonly issues: readonly TemplateMarkupIssueDto[];
  readonly onClose: () => void;
}) {
  return (
    <Modal
      open
      title="Документ не вдалося імпортувати"
      onCancel={onClose}
      footer={
        <Button type="primary" onClick={onClose}>
          Зрозуміло
        </Button>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <ul>
          {issues.map((issue, index) => (
            <li key={`${issue.tag}-${issue.problem}-${index}`}>
              {issue.tag ? (
                <Typography.Text code>{issue.tag}</Typography.Text>
              ) : (
                <Typography.Text>Без мітки</Typography.Text>
              )}
              {' — '}
              {issue.explanation}
            </li>
          ))}
        </ul>
        <MarkupHelp />
      </Space>
    </Modal>
  );
}
