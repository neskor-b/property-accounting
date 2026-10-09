import { TranslationOutlined } from '@ant-design/icons';
import { Button, Dropdown, Tooltip } from 'antd';
import type { GrammaticalCase } from '../../../../shared/document-templates/contract';
import { grammaticalCaseLabels, grammaticalCases } from '../../model/template-field-kinds';

type Props = {
  readonly fieldName: string;
  // Rewrites the text of the field (or of the whole column) in the chosen case.
  readonly onApply: (grammaticalCase: GrammaticalCase) => Promise<void>;
};

// A tool for plain text fields: the choice is not stored with the template, it only rewrites the text.
// The case of a person field is set once, on the field setup page.
export function FieldCaseButton({ fieldName, onApply }: Props) {
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: grammaticalCases.map((value) => ({
          key: value,
          label: grammaticalCaseLabels[value],
        })),
        selectable: false,
        onClick: ({ key }) => void onApply(key as GrammaticalCase),
      }}
    >
      <Tooltip title="Поставити у відмінок">
        <Button
          type="text"
          size="small"
          icon={<TranslationOutlined aria-hidden="true" />}
          aria-label={`Відмінок поля «${fieldName}»`}
        />
      </Tooltip>
    </Dropdown>
  );
}
