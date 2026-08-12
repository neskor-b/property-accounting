import type { ThemeConfig } from 'antd';

export const appTheme: ThemeConfig = {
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
