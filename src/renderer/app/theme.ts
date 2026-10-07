import type { ThemeConfig } from 'antd';

export const appTheme: ThemeConfig = {
  cssVar: { key: 'accounting-app' },

  token: {
    // Brand
    colorPrimary: '#315A82',
    colorInfo: '#315A82',

    // ─────────────────────────────────
    // Surfaces
    // ─────────────────────────────────

    // Do not use colorBgBase as the page background.
    // Keep the base AntD surface white.
    colorBgBase: '#FFFFFF',

    // Background of the whole work area
    colorBgLayout: '#EEF2F6',

    // Card / Table / Form surfaces
    colorBgContainer: '#FFFFFF',

    // Modal / Dropdown / Popover
    colorBgElevated: '#FFFFFF',

    // ─────────────────────────────────
    // Text
    // ─────────────────────────────────

    colorText: '#273444',
    colorTextHeading: '#273444',
    colorTextSecondary: '#5D6B7A',

    // ─────────────────────────────────
    // Borders / separators
    // ─────────────────────────────────

    // Inputs, Select, DatePicker etc.
    colorBorder: '#C7D0D9',

    // Cards, dividers, subtle separators
    colorBorderSecondary: '#DDE3EA',

    // Alternative / subtle surfaces
    colorFillAlter: '#F8FAFC',

    // ─────────────────────────────────
    // Geometry
    // ─────────────────────────────────

    borderRadius: 8,

    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },

  components: {
    Layout: {
      bodyBg: '#EEF2F6',
      headerBg: '#FFFFFF',
      siderBg: '#24384D',
    },

    Menu: {
      darkItemBg: '#24384D',
      darkItemSelectedBg: '#315A82',
    },

    Card: {
      headerBg: '#F8FAFC',

      // A CRM looks better slightly more compact
      // than consumer-oriented cards
      headerHeight: 44,
      headerPadding: 16,
      bodyPadding: 16,
    },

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
