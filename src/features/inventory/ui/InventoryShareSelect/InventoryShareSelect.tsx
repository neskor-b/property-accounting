import type { ReactNode } from 'react';
import { SearchSelect, type SearchSelectSource } from '../../../../renderer/lib/components';

type Props = {
  readonly id: string;
  readonly label: string;
  /** What the closed field shows: the option `value` ('' for none) and whether the field is off. */
  readonly selection: { readonly value: string; readonly disabled: boolean };
  /** The options and their paging; the caller decides which shares are offered. */
  readonly source: SearchSelectSource;
  /** Receives the `value` of the chosen option, or '' when the field is cleared. */
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly feedback: { readonly placeholder: string; readonly emptyNotice: ReactNode };
};

/**
 * The one field that picks a share of a card, shared by an operation line and a document
 * template. It owns the look of the field and its list; which shares are offered, how a choice
 * reads and what an empty list says belong to the caller.
 */
export function InventoryShareSelect({
  id,
  label,
  selection,
  source,
  onChange,
  onBlur,
  feedback,
}: Props) {
  return (
    <SearchSelect
      id={id}
      label={label}
      popupWidth={560}
      placeholder={feedback.placeholder}
      source={source}
      value={selection.value}
      onChange={onChange}
      onBlur={onBlur}
      disabled={selection.disabled}
      emptyNotice={selection.disabled ? null : feedback.emptyNotice}
      popupAction={null}
    />
  );
}
