import { Button, Divider, Select, Typography, type RefSelectProps } from 'antd';
import { useState, type ReactNode, type Ref } from 'react';
import {
  isSearchSelectOptionGroup,
  selectableSearchSelectOptions,
  type SearchSelectSource,
} from './use-search-select-source';
import styles from './SearchSelect.module.css';

type SearchSelectProps = {
  readonly ref?: Ref<RefSelectProps>;
  readonly id: string;
  readonly className?: string;
  readonly popupWidth?: number;
  readonly label: string;
  readonly placeholder: string;
  readonly source: SearchSelectSource;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled?: boolean;
  // §8.7: an empty catalog is named when the field appears, not only when its dropdown opens.
  readonly emptyNotice: ReactNode;
  // An action at the dropdown's end (for example, “Create document”); null when unavailable.
  readonly popupAction: ReactNode;
  // Controls above the options (for example, type tabs). Shown even when the narrowed list is
  // empty, so a tab with no results can still be left.
  readonly popupHeader?: ReactNode;
};

/**
 * A select over a set too large to load: the open list shows `source`'s pages, groups and the
 * «Завантажити ще» footer; the closed field names the selected value. Closing the list resets
 * the search. `value` uses `''` for nothing selected.
 */
export function SearchSelect({
  ref,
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
  // The group of the option under the keyboard or pointer; its heading lights up, so a share is
  // read together with the card it belongs to. Ephemeral list state, gone when the list closes.
  // The group, not the option: moving between options of one group (or between records with no
  // group) sets the same key, and React skips that render.
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const selectedContents = new Map(
    selectableSearchSelectOptions(source.options).map(
      (option) =>
        [option.value, option.selectedContent ?? option.selectedLabel ?? option.label] as const,
    ),
  );
  const listedEntries = source.options.filter((entry) => entry !== source.retainedOption);
  // Once records carry groups, every record starts with a divider: otherwise a single-option
  // record after a group would read as one more child of that group.
  // A record drawn by its feature can take more than one line, so such lists divide them too.
  const dividesRecords = listedEntries.some(
    (entry) => isSearchSelectOptionGroup(entry) || entry.content !== undefined,
  );
  const groupKeyOf = (value: string | null): string | null =>
    listedEntries
      .filter(isSearchSelectOptionGroup)
      .find((group) => group.options.some((option) => option.value === value))?.key ?? null;

  return (
    <>
      <Select
        ref={ref}
        id={id}
        className={className}
        style={{ width: '100%' }}
        popupMatchSelectWidth={popupWidth}
        styles={{ popup: { root: { maxWidth: 'calc(100vw - 32px)' } } }}
        // Ant Design copies an option's class onto the closed field's value as well; the divider
        // rule is scoped to the open list, so the chosen value shows only itself.
        classNames={{ popup: { root: styles.popup } }}
        optionRender={(option) => (
          <div
            className={'grouped' in option.data ? styles.groupedOption : undefined}
            style={popupWidth ? { whiteSpace: 'normal', overflowWrap: 'anywhere' } : undefined}
          >
            {'content' in option.data && option.data.content !== undefined
              ? option.data.content
              : option.label}
          </div>
        )}
        // Dividers sit in the gap between items, and the virtual list measures items without their
        // margins; a grouped list is a page or two of records, so it renders in full instead.
        virtual={!dividesRecords}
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
            setActiveGroupKey(null);
            source.reset();
          }
        }}
        onActive={(next: string | null) => setActiveGroupKey(groupKeyOf(next))}
        labelRender={(selected) => selectedContents.get(String(selected.value)) ?? selected.label}
        options={listedEntries.map((entry, index) => {
          const separated = dividesRecords && index > 0;
          // The divider belongs to the list item itself, outside its box: drawn inside the option it
          // would sit under the hover fill and vanish exactly when the option is pointed at. The
          // rule lives under `.popup`, so the same class on the closed field draws nothing.
          const className = separated ? styles.separatedItem : undefined;
          if (!isSearchSelectOptionGroup(entry)) {
            return { ...entry, className };
          }
          const isActive = entry.key === activeGroupKey;
          return {
            key: entry.key,
            className,
            // The record a group stands for is the main text; its options only qualify it.
            label: (
              <div
                className={
                  isActive
                    ? `${styles.groupHeading} ${styles.groupHeadingActive}`
                    : styles.groupHeading
                }
              >
                {entry.content ?? entry.label}
              </div>
            ),
            title: entry.label,
            options: entry.options.map((option) => ({ ...option, grouped: true })),
          };
        })}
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
