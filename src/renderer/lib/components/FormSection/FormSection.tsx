import { useId, type ReactNode } from 'react';
import styles from './FormSection.module.css';

type FormSectionProps = {
  readonly title: ReactNode;
  /** Одне речення: навіщо ці поля разом і що від них залежить. Не повторює підписи полів. */
  readonly description?: ReactNode;
  readonly children: ReactNode;
};

/**
 * Смислова група полів довгої форми: заголовок і пояснення ліворуч, поля праворуч. Вузький
 * контейнер (модалка, згорнута панель) ставить заголовок над полями — ширину вирішує
 * контейнер, а не вікно, бо та сама форма стоїть і на сторінці, і в модалці.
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
