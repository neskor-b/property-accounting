# Theme

## Compact token summary

- Framework: Ant Design 6 CSS variables and CSS Modules.
- Font: system UI stack, `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`.
- Primary/info: `#315A82`; sidebar: `#24384D`; selected navigation: `#315A82`.
- Workspace: `#EEF2F6`; container/elevated: `#FFFFFF`; subtle fill/table header: `#F8FAFC`.
- Text: `#273444`; secondary text: `#5D6B7A`.
- Border: `#C7D0D9`; subtle border: `#DDE3EA`; hover: `#F5F8FA`.
- Radius: 8px globally, 12px only for the welcome card.
- Layout: 240px sticky sidebar, 72px brand area, 32px content padding, minimum viewport 1024×680.
- Tables: compact 10px vertical / 12px horizontal cell padding.
- Focus: 3px primary outline with 2px offset.

## Raw theme config

```ts
export const appTheme = {
  cssVar: { key: 'accounting-app' },
  token: {
    colorPrimary: '#315A82',
    colorInfo: '#315A82',
    colorBgBase: '#FFFFFF',
    colorBgLayout: '#EEF2F6',
    colorBgContainer: '#FFFFFF',
    colorBgElevated: '#FFFFFF',
    colorText: '#273444',
    colorTextHeading: '#273444',
    colorTextSecondary: '#5D6B7A',
    colorBorder: '#C7D0D9',
    colorBorderSecondary: '#DDE3EA',
    colorFillAlter: '#F8FAFC',
    borderRadius: 8,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },
  components: {
    Layout: { bodyBg: '#EEF2F6', headerBg: '#FFFFFF', siderBg: '#24384D' },
    Menu: { darkItemBg: '#24384D', darkItemSelectedBg: '#315A82' },
    Card: { headerBg: '#F8FAFC', headerHeight: 44, headerPadding: 16, bodyPadding: 16 },
    Table: {
      headerBg: '#F8FAFC',
      headerColor: '#273444',
      borderColor: '#DDE3EA',
      rowHoverBg: '#F5F8FA',
      cellPaddingBlock: 10,
      cellPaddingInline: 12,
    },
  },
};
```

```css
:root {
  color-scheme: light;
  font-family: var(--ant-font-family);
  background: var(--ant-color-bg-base);
  color: var(--ant-color-text-base);
}
* {
  box-sizing: border-box;
}
html,
body,
#root {
  min-width: 1024px;
  min-height: 680px;
  height: 100%;
  margin: 0;
}
:focus-visible {
  outline: 3px solid var(--ant-color-primary);
  outline-offset: 2px;
}
```
