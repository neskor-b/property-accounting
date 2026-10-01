import type { ReactNode } from 'react';
import styles from './FormActions.module.css';

type FormActionsProps = {
  /** Ліва частина смуги: стан форми («Є незбережені зміни») або посилання поруч із діями. */
  readonly status?: ReactNode;
  /** Кнопки завершення форми, головна — остання, праворуч. */
  readonly children: ReactNode;
};

/**
 * Смуга дій довгої форми. Липне до нижнього краю вікна, поки форма довша за екран, тож
 * «Зберегти» видно без прокручування до кінця, а стан поруч пояснює, що саме буде збережено.
 */
export function FormActions({ status, children }: FormActionsProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.status}>{status}</div>
      <div className={styles.buttons}>{children}</div>
    </div>
  );
}
