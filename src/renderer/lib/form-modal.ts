import type { ModalProps } from 'antd';

/**
 * The frame of every quick-create window that holds a whole form: wide, centred, of fixed height
 * (80% of the window) with a scrolling body, so the footer's buttons stay in view however long the
 * form grows. Spread it into `Modal` before the window's own props.
 */
export const formModalProps = {
  width: '70%',
  centered: true,
  styles: {
    container: { height: '80vh', display: 'flex', flexDirection: 'column' },
    // The scrolling body clips the focus ring of its edge fields without this inset.
    body: { flex: 1, minHeight: 0, overflowY: 'auto', paddingBlockStart: 8, paddingInline: 4 },
  },
} as const satisfies ModalProps;
