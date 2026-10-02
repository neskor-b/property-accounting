import { FontColorsOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Tooltip } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { GrammaticalCase } from '../../../../shared/schemas';
import { useInflectMutation } from '../../api/document-template-api';
import { grammaticalCaseLabels, indirectCases } from '../../model/template-field-kinds';

type Props = {
  readonly value: string;
  readonly onInflected: (text: string) => void;
};

// The text is taken as written in the nominative; nothing is stored.
export function InflectTextButton({ value, onInflected }: Props) {
  const { notification } = AntdApp.useApp();
  const inflect = useInflectMutation();

  async function select(grammaticalCase: GrammaticalCase): Promise<void> {
    try {
      const [inflected] = await inflect.mutateAsync([{ text: value, grammaticalCase, as: 'PHRASE', gender: null }]);
      onInflected(inflected.text);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відмінити значення'));
    }
  }

  return (
    <Dropdown
      trigger={['click']}
      disabled={value.trim() === ''}
      menu={{
        items: indirectCases.map((grammaticalCase) => ({ key: grammaticalCase, label: grammaticalCaseLabels[grammaticalCase] })),
        onClick: ({ key }) => void select(key as GrammaticalCase),
      }}
    >
      <Tooltip title="Поставити у відмінок">
        <Button
          type="text"
          loading={inflect.isPending}
          disabled={value.trim() === ''}
          icon={<FontColorsOutlined aria-hidden="true" />}
          aria-label="Поставити у відмінок"
        />
      </Tooltip>
    </Dropdown>
  );
}
