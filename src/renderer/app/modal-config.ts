import type { ConfigProviderProps } from 'antd';

/**
 * Every window of the application, form or not. Centred; as tall as its content up to the window
 * less a 32 px margin above and below, then only the body scrolls while the title and the footer's
 * buttons stay in view, each set off from the body by a line. A click on the backdrop does not
 * close it, so a stray click never discards a filled form; «×», Esc and the window's own
 * «Скасувати» do. The body's inset holds the focus ring of an edge field and the -8 px margins of
 * a `Row` with a 16 px gutter, so a form never grows wider than the window. A window sets none of
 * this itself, only its `width` for its content.
 */
export const appModalConfig = {
  centered: true,
  mask: { closable: false },
  styles: {
    container: { maxHeight: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column' },
    // The title and the buttons stay put while the body scrolls, so a line marks where each ends.
    header: {
      marginBottom: 0,
      paddingBottom: 12,
      borderBottom: '1px solid var(--ant-color-split)',
    },
    // No bottom inset: a form's own sticky action strip must sit on the body's very edge, or the
    // fields scrolling under it show through the gap; a field's own margin spaces the last row.
    body: {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      paddingBlockStart: 16,
      paddingBlockEnd: 0,
      paddingInline: 20,
    },
    footer: { marginTop: 0, paddingTop: 12, borderTop: '1px solid var(--ant-color-split)' },
  },
} as const satisfies ConfigProviderProps['modal'];
