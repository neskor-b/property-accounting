import { useId, type ReactNode } from 'react';
import { Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, type LinkProps } from '@tanstack/react-router';
import styles from './Page.module.css';

type PageProps = {
  readonly title: ReactNode;
  /** The line under the title: a description, a date, a card's state. */
  readonly subtitle?: ReactNode;
  /** Actions on what the screen is about; a part's own controls go in the body. */
  readonly actions?: ReactNode;
  /** Actions that stay on the title's own line. */
  readonly titleActions?: ReactNode;
  /** Keeps rendered screen-level actions available while the page scrolls. */
  readonly stickyHeader?: boolean;
  readonly backTo?: LinkProps['to'];
  readonly backParams?: LinkProps['params'];
  /** Names the destination (a list's tab), never restores a previous state. */
  readonly backSearch?: LinkProps['search'];
  readonly children: ReactNode;
};

/**
 * The outermost element of every route's screen: the labelled section, the level-3 title, an
 * optional back link to `backTo`, the actions row and the body. Knows no route, query or DTO.
 */
export function Page({
  title,
  subtitle,
  actions,
  titleActions,
  stickyHeader = false,
  backTo,
  backParams,
  backSearch,
  children,
}: PageProps) {
  const titleId = useId();
  const headerIsSticky = stickyHeader && (actions != null || titleActions != null);

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      <header
        className={headerIsSticky ? `${styles.header} ${styles.stickyHeader}` : styles.header}
      >
        <div className={styles.heading}>
          {backTo ? (
            <Link
              className={styles.back}
              to={backTo}
              params={backParams}
              search={backSearch}
              aria-label="Назад"
            >
              <ArrowLeftOutlined aria-hidden="true" />
            </Link>
          ) : null}
          <div className={styles.headingText}>
            {/* Zero margin as an inline style: Ant Design's own heading rule is more specific
                than a module class. */}
            <div className={styles.titleRow}>
              <Typography.Title id={titleId} level={3} style={{ margin: 0 }}>
                {title}
              </Typography.Title>
              {titleActions ? <div className={styles.titleActions}>{titleActions}</div> : null}
            </div>
            {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
          </div>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
