import { useId, type ReactNode } from 'react';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Typography } from 'antd';
import { Link, type LinkProps } from '@tanstack/react-router';
import styles from './Page.module.css';

type PageProps = {
  readonly title: ReactNode;
  /** Рядок під заголовком: опис екрана, дата й стан картки. Готовий вузол, не дані. */
  readonly subtitle?: ReactNode;
  /** Батьківський список екрана, у який заглибились. Список і головна його не мають (§8 спеки). */
  readonly backTo?: LinkProps['to'];
  /** Параметри пошуку батьківського маршруту, коли він має значущий дефолт не за замовчуванням. */
  readonly backSearch?: LinkProps['search'];
  /** Дії над предметом сторінки. Межа з тілом — docs/rules/renderer.md §6d. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
};

export function Page({ title, subtitle, backTo, backSearch, actions, children }: PageProps) {
  const titleId = useId();

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.heading}>
          {backTo ? <BackLink to={backTo} search={backSearch} /> : null}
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

type BackLinkProps = {
  readonly to: NonNullable<LinkProps['to']>;
  readonly search: LinkProps['search'];
};

function BackLink({ to, search }: BackLinkProps) {
  return (
    <Link to={to} search={search} className={styles.back} aria-label="Назад">
      <ArrowLeftOutlined aria-hidden="true" />
    </Link>
  );
}
