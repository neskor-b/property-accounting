import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  useHomeOverviewQuery,
  useHomeRelationshipsQuery,
  useHomeRemindersQuery,
  useHomeRecentOperationsQuery,
  useHomeBalanceHealthQuery,
} from '../api/home-api';
import type { HomeDistributionDimension } from '../../../shared/home/contract';
import type { HomeSelection } from './home-search-params';
import { analyticsExportRequestFrom } from './analytics-export-request';
import { getDistributionPresentation } from './distribution-presentation';
import { getRelationshipPresentation } from './relationship-presentation';

const homeRoute = getRouteApi('/');
/** Owns route selection, independent queries, and the single contextual live announcement. */
export function useHomeDashboard() {
  const selection = homeRoute.useSearch();
  const navigate = homeRoute.useNavigate();
  const overview = useHomeOverviewQuery();
  const reminders = useHomeRemindersQuery();
  const recent = useHomeRecentOperationsQuery();
  const health = useHomeBalanceHealthQuery();
  const relationships = useHomeRelationshipsQuery(
    {
      primaryDimension: selection.relationshipPrimary,
      secondaryDimension: selection.relationshipSecondary,
    },
    selection.analyticsMode === 'RELATIONSHIPS',
  );
  const [announcement, setAnnouncement] = useState({ text: '', at: 0 });
  const distribution = overview.data?.distributions.find(
    ({ dimension }) => dimension === selection.dimension,
  );
  const presentation = distribution
    ? getDistributionPresentation({
        distribution,
        ...selection,
        totalValueMinor: overview.data?.summary.totalValueMinor ?? 0,
      })
    : undefined;
  const normalizedView = presentation?.effectiveView;
  const normalizedPage = presentation?.page;
  const notice = presentation?.notice;
  const relationshipPresentation =
    relationships.data?.primaryDimension === selection.relationshipPrimary &&
    relationships.data.secondaryDimension === selection.relationshipSecondary
      ? getRelationshipPresentation({
          relationships: relationships.data,
          sort: selection.relationshipSort,
          page: selection.relationshipPage,
        })
      : undefined;
  const normalizedRelationshipPage = relationshipPresentation?.page;
  // Nothing to export without a positive balance; a relationships tab exports only once it has loaded.
  const analyticsExport = {
    request: analyticsExportRequestFrom(selection),
    disabled:
      overview.data === undefined ||
      overview.data.summary.positionCount === 0 ||
      (selection.analyticsMode === 'RELATIONSHIPS' &&
        (relationshipPresentation === undefined || relationships.isError)),
  };
  // The authoritative query may make a persisted page or donut choice invalid.
  useEffect(() => {
    const distributionChanged =
      normalizedView !== undefined &&
      normalizedPage !== undefined &&
      (normalizedView !== selection.view || normalizedPage !== selection.page);
    const relationshipChanged =
      normalizedRelationshipPage !== undefined &&
      normalizedRelationshipPage !== selection.relationshipPage;
    if (distributionChanged || relationshipChanged) {
      void navigate({
        replace: true,
        resetScroll: false,
        search: (current) => ({
          ...current,
          ...(distributionChanged ? { view: normalizedView, page: normalizedPage } : {}),
          ...(relationshipChanged ? { relationshipPage: normalizedRelationshipPage } : {}),
        }),
      }).then(() => {
        if (notice) setAnnouncement({ text: notice, at: Date.now() });
      });
    }
  }, [
    normalizedView,
    normalizedPage,
    normalizedRelationshipPage,
    selection.view,
    selection.page,
    selection.relationshipPage,
    navigate,
    notice,
  ]);
  const failedSections = [
    overview.isError && 'огляд',
    reminders.isError && 'нагадування',
    recent.isError && 'останні операції',
    health.isError && 'стан журналу',
    selection.analyticsMode === 'RELATIONSHIPS' && relationships.isError && 'зв’язки залишків',
  ]
    .filter(Boolean)
    .join(', ');
  const latestErrorAt = Math.max(
    overview.errorUpdatedAt,
    reminders.errorUpdatedAt,
    recent.errorUpdatedAt,
    health.errorUpdatedAt,
    selection.analyticsMode === 'RELATIONSHIPS' ? relationships.errorUpdatedAt : 0,
  );
  function onSelectionChange(patch: Partial<HomeSelection>): void {
    if (patch.attention && reminders.data) {
      const groups = {
        UNSIGNED: reminders.data.unsignedDocuments,
        SIGNED_WITHOUT_POSTING: reminders.data.signedWithoutPostedOperation,
        UNFINISHED: reminders.data.unfinishedDocuments,
        DRAFTS: reminders.data.draftOperations,
      };
      const labels = {
        UNSIGNED: 'Без підпису',
        SIGNED_WITHOUT_POSTING: 'Підписано без проведення',
        UNFINISHED: 'Без завершального статусу',
        DRAFTS: 'Чернетки операцій',
      };
      setAnnouncement({
        text: `${labels[patch.attention]}: ${groups[patch.attention].totalCount} записів.`,
        at: Date.now(),
      });
    }
    void navigate({
      resetScroll: false,
      search: (current) => ({
        ...current,
        ...patch,
        ...(patch.dimension &&
        patch.dimension !== ('dimension' in current ? current.dimension : 'LOCATION')
          ? { page: 1 }
          : {}),
        ...(patch.relationshipSort &&
        patch.relationshipSort !==
          ('relationshipSort' in current ? current.relationshipSort : 'RELATIONS')
          ? { relationshipPage: 1 }
          : {}),
      }),
    });
  }
  function onRelationshipDimensionChange(
    slot: 'PRIMARY' | 'SECONDARY',
    dimension: HomeDistributionDimension,
  ): void {
    const collides =
      (slot === 'PRIMARY' && dimension === selection.relationshipSecondary) ||
      (slot === 'SECONDARY' && dimension === selection.relationshipPrimary);
    onSelectionChange(
      collides
        ? {
            relationshipPrimary: selection.relationshipSecondary,
            relationshipSecondary: selection.relationshipPrimary,
            relationshipPage: 1,
          }
        : {
            [slot === 'PRIMARY' ? 'relationshipPrimary' : 'relationshipSecondary']: dimension,
            relationshipPage: 1,
          },
    );
  }
  function swapRelationshipDimensions(): void {
    onSelectionChange({
      relationshipPrimary: selection.relationshipSecondary,
      relationshipSecondary: selection.relationshipPrimary,
      relationshipPage: 1,
    });
  }
  return {
    overview,
    reminders,
    recent,
    health,
    relationships,
    selection,
    analyticsExport,
    onSelectionChange,
    onRelationshipDimensionChange,
    swapRelationshipDimensions,
    announcement:
      failedSections && latestErrorAt > announcement.at
        ? `Не вдалося оновити: ${failedSections}.`
        : announcement.text,
    distribution,
    presentation,
    relationshipPresentation,
  };
}
