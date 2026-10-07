import type { ReactNode } from 'react';
import styles from './FormActions.module.css';

type FormActionsProps = {
  /** Left part of the strip: form state («Є незбережені зміни») or a link next to the actions. */
  readonly status?: ReactNode;
  /** Form completion buttons, the primary one last, on the right. */
  readonly children: ReactNode;
};

/**
 * Action strip of a long form. Sticks to the bottom edge of the window while the form is taller than
 * the screen, so «Зберегти» is visible without scrolling to the end, and the state next to it explains
 * what exactly will be saved.
 */
export function FormActions({ status, children }: FormActionsProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.status}>{status}</div>
      <div className={styles.buttons}>{children}</div>
    </div>
  );
}
