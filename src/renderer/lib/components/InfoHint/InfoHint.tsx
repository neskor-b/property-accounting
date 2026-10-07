import { Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';

type InfoHintProps = {
  readonly text: string;
};

/**
 * Explains one concept next to a field label or a section heading: one look for every hint, an
 * icon reachable from the keyboard, `text` shown on hover or focus.
 */
export function InfoHint({ text }: InfoHintProps) {
  return (
    <Tooltip title={text} trigger={['hover', 'focus']}>
      {/* The icon carries meaning, so it is not aria-hidden: mouse, keyboard and screen reader
          all reach the same text. */}
      <InfoCircleOutlined
        tabIndex={0}
        aria-label={text}
        style={{ color: 'var(--ant-color-text-tertiary)' }}
      />
    </Tooltip>
  );
}
