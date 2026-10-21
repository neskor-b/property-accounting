import type { TablePaginationConfig } from 'antd';

/** Route-controlled pagination for a fully loaded catalog. Ant Design slices rows locally. */
export type CatalogPagination = Pick<TablePaginationConfig, 'current' | 'pageSize' | 'onChange'>;

/** Bounds a catalog table to the window, reserving room for headings, controls and pagination. */
export function catalogTableProps(pagination: CatalogPagination) {
  return {
    pagination: {
      ...pagination,
      showSizeChanger: true,
      pageSizeOptions: [10, 20, 50, 100],
    },
    scroll: { y: 'max(120px, calc(100vh - 440px))' },
  };
}
