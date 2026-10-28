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
    // The inset holds both the focus ring of an edge field and the -8 px margins of a `Row` with a
    // 16 px gutter; with less, the form grows wider than the scrolling body and scrolls sideways.
    body: { flex: 1, minHeight: 0, overflowY: 'auto', paddingBlockStart: 8, paddingInline: 20 },
  },
} as const satisfies ModalProps;
