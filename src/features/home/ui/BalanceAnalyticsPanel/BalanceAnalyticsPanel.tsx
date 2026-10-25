import { Tabs } from 'antd';
import type {
  HomeDistributionDimension,
  HomeOverviewDto,
  HomeRelationshipGroupDto,
} from '../../../../shared/home/contract';
import type { HomeSelection } from '../../model/home-search-params';
import type { HomeRelationshipSort } from '../../model/relationship-presentation';
import { DistributionPanel } from '../DistributionPanel';
import { RelationshipPanel } from '../RelationshipPanel';

/** Presents the one- and two-dimensional views as two aspects of one balance analysis. */
export function BalanceAnalyticsPanel({
  overview,
  selection,
  relationships,
  relationshipPresentation,
  onSelectionChange,
  onRelationshipDimensionChange,
  onSwapRelationshipDimensions,
}: {
  readonly overview: HomeOverviewDto;
  readonly selection: HomeSelection;
  readonly relationships: {
    readonly isError: boolean;
    readonly isFetching: boolean;
    readonly refetch: () => unknown;
  };
  readonly relationshipPresentation:
    | {
        readonly sortedGroups: readonly HomeRelationshipGroupDto[];
        readonly page: number;
      }
    | undefined;
  readonly onSelectionChange: (patch: Partial<HomeSelection>) => void;
  readonly onRelationshipDimensionChange: (
    slot: 'PRIMARY' | 'SECONDARY',
    dimension: HomeDistributionDimension,
  ) => void;
  readonly onSwapRelationshipDimensions: () => void;
}) {
  return (
    <Tabs
      activeKey={selection.analyticsMode}
      onChange={(analyticsMode) =>
        onSelectionChange({ analyticsMode: analyticsMode as HomeSelection['analyticsMode'] })
      }
      items={[
        {
          key: 'DISTRIBUTION',
          label: 'Розподіл',
          destroyOnHidden: true,
          children: (
            <DistributionPanel
              overview={overview}
              selection={selection}
              onSelectionChange={onSelectionChange}
            />
          ),
        },
        {
          key: 'RELATIONSHIPS',
          label: "Зв'язки",
          children: (
            <RelationshipPanel
              overview={overview}
              selection={selection}
              request={{
                presentation: relationshipPresentation,
                isError: relationships.isError,
                isFetching: relationships.isFetching,
                refetch: relationships.refetch,
              }}
              actions={{
                onDimensionChange: onRelationshipDimensionChange,
                onSwap: onSwapRelationshipDimensions,
                onSortChange: (relationshipSort: HomeRelationshipSort) =>
                  onSelectionChange({ relationshipSort }),
                onPageChange: (relationshipPage) => onSelectionChange({ relationshipPage }),
              }}
            />
          ),
        },
      ]}
    />
  );
}
