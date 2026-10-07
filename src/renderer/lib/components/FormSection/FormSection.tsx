import { useId, type ReactNode } from 'react';
import styles from './FormSection.module.css';

type FormSectionProps = {
  readonly title: ReactNode;
  /** One sentence: why these fields are together and what depends on them. Does not repeat field labels. */
  readonly description?: ReactNode;
  readonly children: ReactNode;
};

/**
 * Semantic group of fields of a long form: title and explanation on the left, fields on the right. A narrow
 * container (modal, collapsed panel) puts the title above the fields: the container decides the width,
 * not the window, because the same form sits both on a page and in a modal.
 */
export function FormSection({ title, description, children }: FormSectionProps) {
  const titleId = useId();

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <div className={styles.layout}>
        <header className={styles.header}>
          <h4 id={titleId} className={styles.title}>
            {title}
          </h4>
          {description ? <p className={styles.description}>{description}</p> : null}
        </header>
        <div className={styles.fields}>{children}</div>
      </div>
    </section>
  );
}
