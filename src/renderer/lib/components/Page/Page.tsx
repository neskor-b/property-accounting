import { useId, type ReactNode } from 'react';
import { Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, type LinkProps } from '@tanstack/react-router';
import styles from './Page.module.css';

type PageProps = {
  readonly title: ReactNode;
  /** Рядок під заголовком: опис екрана, дата й стан картки. Готовий вузол, не дані. */
  readonly subtitle?: ReactNode;
  /** Дії над предметом сторінки. Межа з тілом — docs/rules/renderer.md §6d. */
  readonly actions?: ReactNode;
  readonly backTo?: LinkProps['to'];
  /** Іменує місце призначення, а не відновлює стан: вкладка, на якій живе перелік. */
  readonly backSearch?: LinkProps['search'];
  readonly children: ReactNode;
};

export function Page({ title, subtitle, actions, backTo, backSearch, children }: PageProps) {
  const titleId = useId();

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.heading}>
          {backTo ? (
            <Link className={styles.back} to={backTo} search={backSearch} aria-label="Назад">
              <ArrowLeftOutlined aria-hidden="true" />
            </Link>
          ) : null}
          <div className={styles.headingText}>
            {/* Нульовий margin — інлайновим стилем, а не класом модуля: власне правило
                Ant Design (`h3.ant-typography`) специфічніше за клас, і перебивати його
                довелося б `!important` (§6a, порядок власників: проп перед CSS-модулем). */}
            <Typography.Title id={titleId} level={3} style={{ margin: 0 }}>
              {title}
            </Typography.Title>
            {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
          </div>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
