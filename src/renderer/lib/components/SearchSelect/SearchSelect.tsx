import { Divider, Select, Typography } from 'antd';
import type { ReactNode, UIEvent } from 'react';
import type { SearchSelectSource } from './use-search-select-source';
import styles from './SearchSelect.module.css';

// Start loading just before the physical end of the list so the next page can arrive before the
// user reaches empty space.
const loadMoreThresholdPixels = 32;

type SearchSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string;
  readonly source: SearchSelectSource;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
  // §8.7: an empty catalog is named when the field appears, not only when its dropdown opens.
  readonly emptyNotice: ReactNode;
  // An action at the dropdown's end (for example, “Create document”); null when unavailable.
  readonly popupAction: ReactNode;
};

export function SearchSelect({
  id,
  label,
  placeholder,
  source,
  value,
  onChange,
  onBlur,
  disabled,
  emptyNotice,
  popupAction,
}: SearchSelectProps) {
  function handlePopupScroll(event: UIEvent<HTMLDivElement>): void {
    const popup = event.currentTarget;
    const isNearBottom =
      popup.scrollTop + popup.offsetHeight >= popup.scrollHeight - loadMoreThresholdPixels;
    if (isNearBottom) {
      source.loadMore();
    }
  }

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        showSearch
        // Search runs on the backend. Ant Design's client-side filter would hide results whose
        // label does not literally contain the input, e.g. an inventory number matched by name.
        filterOption={false}
        placeholder={placeholder}
        loading={source.isLoading}
        disabled={disabled || source.isError}
        // Ant Design shows a placeholder only for null/undefined; leave the form's '' sentinel
        // intact by mapping it solely at the Select boundary.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onSearch={source.setQuery}
        onBlur={onBlur}
        onPopupScroll={handlePopupScroll}
        options={[...source.options]}
        popupRender={(menu) => {
          if (source.isEmptyCatalog) {
            // The empty catalog is already named under the field; do not duplicate that copy in
            // the open dropdown.
            return popupAction ? <div className={styles.popupAction}>{popupAction}</div> : menu;
          }
          return (
            <>
              {menu}
              <Divider style={{ margin: '4px 0' }} />
              <div className={styles.popupFooter}>
                <Typography.Text type="secondary">
                  {source.isFetchingNextPage
                    ? 'Завантаження…'
                    : `Показано ${source.loadedResultCount} з ${source.total}`}
                </Typography.Text>
                {popupAction}
              </div>
            </>
          );
        }}
      />
      {source.isEmptyCatalog ? emptyNotice : null}
      {source.errorMessage ? (
        <Typography.Text type="danger" className={styles.notice}>
          {source.errorMessage}
        </Typography.Text>
      ) : null}
    </>
  );
}
