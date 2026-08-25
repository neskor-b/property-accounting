import type { ThemeConfig } from 'antd';

export const appTheme: ThemeConfig = {
  // `app.css` reads Ant Design's base color/font tokens as CSS custom properties
  // (`var(--ant-color-bg-base)` etc.) instead of duplicating their literal values, so the two
  // never drift. Ant Design only emits those properties onto the DOM when `cssVar` is enabled,
  // and only inside the subtree of the Ant Design component that carries the generated scope
  // class — never on `<html>` itself, which sits above any component. `key` pins that scope
  // class to a stable, known name instead of a per-render generated one, so `index.html` can put
  // the same class on `<html>` and let `:root`'s `var(...)` declarations actually resolve.
  cssVar: { key: 'accounting-app' },
  token: {
    colorPrimary: '#315a82',
    colorInfo: '#315a82',
    colorBgBase: '#f4f6f8',
    colorTextBase: '#273444',
    borderRadius: 8,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },
  components: {
    Layout: {
      bodyBg: '#f4f6f8',
      headerBg: '#ffffff',
      siderBg: '#24384d',
    },
    Menu: {
      darkItemBg: '#24384d',
      darkItemSelectedBg: '#315a82',
    },
    Table: {
      cellPaddingBlock: 10,
      cellPaddingInline: 12,
    },
  },
};
