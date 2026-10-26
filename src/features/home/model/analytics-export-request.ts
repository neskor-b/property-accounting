import type { HomeAnalyticsExportRequest } from '../../../shared/home/contract';
import type { HomeSelection } from './home-search-params';

/** The analytics tab and choices on screen, as the request the export writes to a file. */
export function analyticsExportRequestFrom(selection: HomeSelection): HomeAnalyticsExportRequest {
  return selection.analyticsMode === 'DISTRIBUTION'
    ? { mode: 'DISTRIBUTION', dimension: selection.dimension, metric: selection.metric }
    : {
        mode: 'RELATIONSHIPS',
        primaryDimension: selection.relationshipPrimary,
        secondaryDimension: selection.relationshipSecondary,
        sort: selection.relationshipSort,
      };
}
