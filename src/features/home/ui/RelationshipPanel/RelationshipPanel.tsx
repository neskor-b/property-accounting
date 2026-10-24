import { SwapOutlined } from '@ant-design/icons';
import { Alert, Button, Empty, Flex, Select, Skeleton, Typography } from 'antd';
import type {
  HomeDistributionDimension,
  HomeOverviewDto,
  HomeRelationshipGroupDto,
} from '../../../../shared/home/contract';
import { dimensionLabels } from '../../model/distribution-presentation';
import type { HomeSelection } from '../../model/home-search-params';
import type { HomeRelationshipSort } from '../../model/relationship-presentation';
import { RelationshipTable } from '../RelationshipTable';

type RelationshipPresentation = {
  readonly sortedGroups: readonly HomeRelationshipGroupDto[];
  readonly page: number;
};

const dimensions = Object.keys(dimensionLabels) as HomeDistributionDimension[];

/** Owns the controls and local request states for the selected relationship pair. */
export function RelationshipPanel({
  overview,
  selection,
  presentation,
  isError,
  isFetching,
  refetch,
  onDimensionChange,
  onSwap,
  onSortChange,
  onPageChange,
}: {
  readonly overview: HomeOverviewDto;
  readonly selection: HomeSelection;
  readonly presentation: RelationshipPresentation | undefined;
  readonly isError: boolean;
  readonly isFetching: boolean;
  readonly refetch: () => unknown;
  readonly onDimensionChange: (
    slot: 'PRIMARY' | 'SECONDARY',
    dimension: HomeDistributionDimension,
  ) => void;
  readonly onSwap: () => void;
  readonly onSortChange: (sort: HomeRelationshipSort) => void;
  readonly onPageChange: (page: number) => void;
}) {
  const optionsFor = (disabled: HomeDistributionDimension) =>
    dimensions.map((value) => ({
      value,
      label: dimensionLabels[value],
      disabled: value === disabled,
    }));
  return (
    <Flex vertical gap="middle">
      <Flex wrap gap="middle" align="end">
        <label>
          Основний вимір{' '}
          <Select
            aria-label="Основний вимір"
            value={selection.relationshipPrimary}
            options={optionsFor(selection.relationshipSecondary)}
            onChange={(dimension) => onDimensionChange('PRIMARY', dimension)}
            style={{ minWidth: 220 }}
          />
        </label>
        <label>
          Пов'язаний вимір{' '}
          <Select
            aria-label="Пов'язаний вимір"
            value={selection.relationshipSecondary}
            options={optionsFor(selection.relationshipPrimary)}
            onChange={(dimension) => onDimensionChange('SECONDARY', dimension)}
            style={{ minWidth: 220 }}
          />
        </label>
        <Button icon={<SwapOutlined />} onClick={onSwap}>
          Поміняти місцями
        </Button>
      </Flex>
      <Typography.Text type="secondary">
        Перетини позитивних поточних залишків за двома вимірами.
      </Typography.Text>
      {overview.summary.positionCount === 0 ? (
        <Empty description="Майна з позитивним залишком немає" />
      ) : presentation === undefined ? (
        isError ? (
          <Alert
            role="group"
            aria-live="off"
            type="error"
            title="Не вдалося завантажити зв'язки залишків"
            action={<Button onClick={() => void refetch()}>Повторити</Button>}
          />
        ) : (
          <Skeleton active paragraph={{ rows: 5 }} />
        )
      ) : (
        <Flex vertical gap="middle">
          {isError && (
            <Alert
              role="group"
              aria-live="off"
              type="warning"
              title="Зв'язки залишків: попередні дані не оновлено"
              action={<Button onClick={() => void refetch()}>Повторити</Button>}
            />
          )}
          <RelationshipTable
            key={`${selection.relationshipPrimary}:${selection.relationshipSecondary}`}
            groups={presentation.sortedGroups}
            primaryDimension={selection.relationshipPrimary}
            secondaryDimension={selection.relationshipSecondary}
            totalValueMinor={overview.summary.totalValueMinor}
            sort={selection.relationshipSort}
            page={presentation.page}
            loading={isFetching}
            onSortChange={onSortChange}
            onPageChange={onPageChange}
          />
        </Flex>
      )}
    </Flex>
  );
}
