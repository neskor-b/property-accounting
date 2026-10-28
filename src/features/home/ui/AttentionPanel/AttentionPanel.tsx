import { Badge, Empty, Flex, Grid, Table, Tabs, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { formatDate } from '../../../../renderer/lib/format-date';
import type {
  HomeRemindersDto,
  HomeDocumentReminderDto,
  HomeOperationReminderDto,
} from '../../../../shared/home/contract';
import type { HomeSelection } from '../../model/home-search-params';

type Category = NonNullable<HomeSelection['attention']>;
type Reminder = HomeDocumentReminderDto | HomeOperationReminderDto;
const categories: Record<
  Category,
  { readonly field: keyof HomeRemindersDto; readonly title: string }
> = {
  UNSIGNED: { field: 'unsignedDocuments', title: 'Без підпису' },
  SIGNED_WITHOUT_POSTING: {
    field: 'signedWithoutPostedOperation',
    title: 'Підписано без проведення',
  },
  UNFINISHED: { field: 'unfinishedDocuments', title: 'Без завершального статусу' },
  DRAFTS: { field: 'draftOperations', title: 'Чернетки операцій' },
};
/** Four always-visible counts are independent reminders, not an additive total. */
export function AttentionPanel({
  reminders,
  activeCategory,
  onCategoryChange,
}: {
  readonly reminders: HomeRemindersDto;
  readonly activeCategory: HomeSelection['attention'];
  readonly onCategoryChange: (category: Category) => void;
}) {
  const screens = Grid.useBreakpoint();
  const keys = Object.keys(categories) as Category[];
  const active =
    activeCategory ??
    keys.find((key) => reminders[categories[key].field].totalCount > 0) ??
    'UNSIGNED';
  const allClear = keys.every((key) => reminders[categories[key].field].totalCount === 0);
  return (
    <Flex vertical gap="small">
      {allClear && <Typography.Text>Усе опрацьовано</Typography.Text>}
      <Tabs
        activeKey={active}
        onChange={(key) => onCategoryChange(key as Category)}
        tabPlacement={screens.xl ? 'top' : 'start'}
        items={keys.map((key) => {
          const category = categories[key];
          const group = reminders[category.field];
          return {
            key,
            label: (
              <Flex gap="small" align="center" wrap>
                <span>
                  {key === 'SIGNED_WITHOUT_POSTING' ? (
                    <>
                      Підписано
                      <br />
                      без проведення
                    </>
                  ) : key === 'UNFINISHED' ? (
                    <>
                      Без завершального
                      <br />
                      статусу
                    </>
                  ) : (
                    category.title
                  )}
                </span>
                <Badge
                  count={group.totalCount}
                  overflowCount={Number.MAX_SAFE_INTEGER}
                  showZero
                  color="var(--ant-color-text-secondary)"
                />
              </Flex>
            ),
            children: (
              <Flex vertical gap="small">
                <Table<Reminder>
                  size="small"
                  pagination={false}
                  dataSource={[...group.items]}
                  rowKey={(row) => ('operationId' in row ? row.operationId : row.documentId)}
                  locale={{
                    emptyText: (
                      <Empty
                        description="У цій категорії немає записів"
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                      />
                    ),
                  }}
                  columns={[
                    {
                      title: 'Запис',
                      render: (_, row) =>
                        'operationId' in row ? (
                          <Link
                            to="/operations/$operationId"
                            params={{ operationId: row.operationId }}
                          >
                            {row.operationTypeName}
                          </Link>
                        ) : (
                          <Link to="/documents/$documentId" params={{ documentId: row.documentId }}>
                            {row.documentTypeName} · {row.number ?? 'Без номера'}
                          </Link>
                        ),
                    },
                    {
                      title: 'Дата',
                      render: (_, row) =>
                        'operationId' in row
                          ? formatDate(row.operationDate)
                          : row.documentDate
                            ? formatDate(row.documentDate)
                            : 'Не зазначено',
                    },
                    ...(key === 'DRAFTS'
                      ? [
                          {
                            title: 'Документ-підстава',
                            render: (_: unknown, row: Reminder) =>
                              'operationId' in row && row.basisDocuments[0] ? (
                                <Link
                                  to="/documents/$documentId"
                                  params={{ documentId: row.basisDocuments[0].documentId }}
                                >
                                  {row.basisDocuments[0].documentTypeName} ·{' '}
                                  {row.basisDocuments[0].number ?? 'Без номера'}
                                </Link>
                              ) : (
                                'Без документа'
                              ),
                          },
                        ]
                      : []),
                    {
                      title: 'Стан',
                      render: (_, row) => ('operationId' in row ? 'Чернетка' : row.statusName),
                    },
                  ]}
                />
                {key === 'DRAFTS' ? (
                  <Link to="/operations" search={{ state: 'DRAFT', page: 1 }}>
                    Переглянути всі ({group.totalCount})
                  </Link>
                ) : (
                  <Link to="/documents" search={{ attention: key, page: 1, query: '' }}>
                    Переглянути всі ({group.totalCount})
                  </Link>
                )}
              </Flex>
            ),
          };
        })}
      />
    </Flex>
  );
}
