import type { ConfigProviderProps } from 'antd';

/**
 * Every window of the application, form or not. Centred; as tall as its content up to the window
 * less a 32 px margin above and below, then only the body scrolls while the title and the footer's
 * buttons stay in view. A click on the backdrop does not close it, so a stray click never discards
 * a filled form; «×», Esc and the window's own «Скасувати» do. The body's inset holds the focus
 * ring of an edge field and the -8 px margins of a `Row` with a 16 px gutter, so a form never grows
 * wider than the window. A window sets none of this itself, only its `width` for its content.
 */
export const appModalConfig = {
  centered: true,
  mask: { closable: false },
  styles: {
    container: { maxHeight: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column' },
    body: { flex: 1, minHeight: 0, overflowY: 'auto', paddingBlockStart: 8, paddingInline: 8 },
  },
} as const satisfies ConfigProviderProps['modal'];
