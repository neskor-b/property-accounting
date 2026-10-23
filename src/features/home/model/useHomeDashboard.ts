import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  useHomeOverviewQuery,
  useHomeRemindersQuery,
  useHomeRecentOperationsQuery,
  useHomeBalanceHealthQuery,
} from '../api/home-api';
import type { HomeSelection } from './home-search-params';
import { getDistributionPresentation } from './distribution-presentation';

const homeRoute = getRouteApi('/');
/** Owns route selection, independent queries, and the single contextual live announcement. */
export function useHomeDashboard() {
  const selection = homeRoute.useSearch();
  const navigate = homeRoute.useNavigate();
  const overview = useHomeOverviewQuery();
  const reminders = useHomeRemindersQuery();
  const recent = useHomeRecentOperationsQuery();
  const health = useHomeBalanceHealthQuery();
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
  // The authoritative query may make a persisted page or donut choice invalid.
  useEffect(() => {
    if (
      normalizedView &&
      normalizedPage &&
      (normalizedView !== selection.view || normalizedPage !== selection.page)
    ) {
      void navigate({
        replace: true,
        resetScroll: false,
        search: (current) => ({ ...current, view: normalizedView, page: normalizedPage }),
      }).then(() => {
        if (notice) setAnnouncement({ text: notice, at: Date.now() });
      });
    }
  }, [normalizedView, normalizedPage, selection.view, selection.page, navigate, notice]);
  const failedSections = [
    overview.isError && 'огляд',
    reminders.isError && 'нагадування',
    recent.isError && 'останні операції',
    health.isError && 'стан журналу',
  ]
    .filter(Boolean)
    .join(', ');
  const latestErrorAt = Math.max(
    overview.errorUpdatedAt,
    reminders.errorUpdatedAt,
    recent.errorUpdatedAt,
    health.errorUpdatedAt,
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
        ...(patch.dimension === 'LOCATION' ? { view: 'TABLE' as const } : {}),
        ...(patch.dimension &&
        patch.dimension !== ('dimension' in current ? current.dimension : 'SOURCE')
          ? { page: 1 }
          : {}),
      }),
    });
  }
  return {
    overview,
    reminders,
    recent,
    health,
    selection,
    onSelectionChange,
    announcement:
      failedSections && latestErrorAt > announcement.at
        ? `Не вдалося оновити: ${failedSections}.`
        : announcement.text,
    distribution,
    presentation,
  };
}
