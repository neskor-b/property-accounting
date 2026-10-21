import type { CollapseProps } from 'antd';
import { Badge, Collapse, Flex, Typography } from 'antd';
import type {
  DataQualityGroupDto,
  DataQualityReportDto,
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../../shared/data-quality/contract';
import { dataQualityGroupTexts, groupProblemCount } from '../../model/data-quality-groups';
import { LongList } from '../../../../renderer/lib/long-list';
import { DataQualityTargetLink } from '../DataQualityTargetLink';
import styles from './DataQualityGroups.module.css';

const referenceKindLabels = {
  ACCOUNTING_BOOK: 'Книга обліку',
  INVENTORY_CATEGORY: 'Категорія',
  DOCUMENT_REGISTER: 'Журнал реєстрації',
  STATUS: 'Статус',
} as const satisfies Record<UnusedReferenceKind, string>;

/** The kind of record a row of the unused-records check names, `null` where the link says it. */
function kindLabel(target: DataQualityTargetDto): string | null {
  if (target.kind === 'REFERENCE') return referenceKindLabels[target.referenceKind];
  if (target.kind === 'LOCATION') return 'Місце зберігання';
  return null;
}

// Rows of the two list shapes in estimated heights: a link line, and a cluster of a title and its cards.
const TARGET_ROW_HEIGHT = 28;
const CLUSTER_ROW_HEIGHT = 80;

function GroupContent({ group }: { readonly group: DataQualityGroupDto }) {
  return (
    <>
      <Typography.Text type="secondary" className={styles.hint}>
        {dataQualityGroupTexts[group.code].hint}
      </Typography.Text>
      {group.code === 'SIMILAR_CARD_NAMES' ? (
        <div role="list" className={styles.clusters}>
          <LongList
            count={group.clusters.length}
            getRowKey={(index) => group.clusters[index]?.[0]?.inventoryItemId ?? String(index)}
            estimateRowHeight={CLUSTER_ROW_HEIGHT}
            renderRow={(index) => {
              const cluster = group.clusters[index] ?? [];
              return (
                <section role="listitem" className={styles.cluster}>
                  <Typography.Text strong>{cluster[0]?.name}</Typography.Text>
                  <ul className={styles.list}>
                    {cluster.map((card) => (
                      <li key={card.inventoryItemId}>
                        <DataQualityTargetLink target={card} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            }}
          />
        </div>
      ) : (
        <div role="list" className={styles.list}>
          <LongList
            count={group.items.length}
            getRowKey={(index) => JSON.stringify(group.items[index])}
            estimateRowHeight={TARGET_ROW_HEIGHT}
            renderRow={(index) => {
              const target = group.items[index];
              if (target === undefined) return null;
              const label = kindLabel(target);
              return (
                <div role="listitem" className={styles.item}>
                  {label !== null ? (
                    <Typography.Text type="secondary">{label}: </Typography.Text>
                  ) : null}
                  <DataQualityTargetLink target={target} />
                </div>
              );
            }}
          />
        </div>
      )}
    </>
  );
}

type DataQualityGroupsProps = { readonly report: DataQualityReportDto };

// One collapsible section per check, in the report's order: the count of problems in the header,
// the hint and the linked rows inside. A clean check is a disabled section reading «Зауважень немає».
export function DataQualityGroups({ report }: DataQualityGroupsProps) {
  const items: CollapseProps['items'] = report.groups.map((group) => {
    const count = groupProblemCount(group);
    return {
      key: group.code,
      collapsible: count === 0 ? 'disabled' : undefined,
      label: (
        <Flex justify="space-between" align="center" gap="small">
          <Typography.Text>{dataQualityGroupTexts[group.code].title}</Typography.Text>
          {count === 0 ? (
            <Typography.Text type="secondary">Зауважень немає</Typography.Text>
          ) : (
            <Badge count={count} color="var(--ant-color-warning)" />
          )}
        </Flex>
      ),
      children: <GroupContent group={group} />,
    };
  });

  return (
    <Collapse
      items={items}
      styles={{
        header: { alignItems: 'center', padding: '15px 16px' },
        body: { padding: '0 16px 16px' },
      }}
    />
  );
}
