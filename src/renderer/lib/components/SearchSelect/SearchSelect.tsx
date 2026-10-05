import { Button, Divider, Select, Typography } from 'antd';
import type { ReactNode } from 'react';
import type { SearchSelectSource } from './use-search-select-source';
import styles from './SearchSelect.module.css';

type SearchSelectProps = {
  readonly id: string;
  readonly className?: string;
  readonly popupWidth?: number;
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
  // Controls above the options (for example, type tabs). Shown even when the narrowed list is
  // empty, so a tab with no results can still be left.
  readonly popupHeader?: ReactNode;
};

export function SearchSelect({
  id,
  className,
  popupWidth,
  label,
  placeholder,
  source,
  value,
  onChange,
  onBlur,
  disabled,
  emptyNotice,
  popupAction,
  popupHeader,
}: SearchSelectProps) {
  return (
    <>
      <Select
        id={id}
        className={className}
        style={{ width: '100%' }}
        popupMatchSelectWidth={popupWidth}
        styles={{ popup: { root: { maxWidth: 'calc(100vw - 32px)' } } }}
        optionRender={popupWidth ? (option) => <div style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{option.label}</div> : undefined}
        aria-label={label}
        allowClear
        showSearch={{
          filterOption: false,
          onSearch: source.setQuery,
        }}
        placeholder={placeholder}
        loading={source.isLoading}
        disabled={disabled || source.isError}
        // Ant Design shows a placeholder only for null/undefined; leave the form's '' sentinel
        // intact by mapping it solely at the Select boundary.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            source.reset();
          }
        }}
        options={[...source.options]}
        popupRender={(menu) => {
          if (source.isEmptyCatalog) {
            // The empty catalog is already named under the field; do not duplicate that copy in
            // the open dropdown.
            return (
              <>
                {popupHeader}
                {popupAction ? <div className={styles.popupAction}>{popupAction}</div> : menu}
              </>
            );
          }
          return (
            <>
              {popupHeader}
              {menu}
              {source.hasNextPage || popupAction ? (
                <>
                  <Divider style={{ margin: '4px 0' }} />
                  <div className={styles.popupFooter}>
                    <Typography.Text type="secondary">
                      {source.isFetchingNextPage
                        ? 'Завантаження…'
                        : `Показано ${source.loadedResultCount} з ${source.total}`}
                    </Typography.Text>
                    <div className={styles.popupActions}>
                      {source.hasNextPage ? (
                        <Button
                          size="small"
                          type="link"
                          loading={source.isFetchingNextPage}
                          disabled={source.isFetchingNextPage}
                          onClick={source.loadMore}
                        >
                          {source.isFetchingNextPage ? 'Завантаження…' : 'Завантажити ще'}
                        </Button>
                      ) : null}
                      {popupAction}
                    </div>
                  </div>
                </>
              ) : null}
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
