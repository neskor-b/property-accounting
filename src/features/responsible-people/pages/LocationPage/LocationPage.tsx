import { getRouteApi } from '@tanstack/react-router';
import { Button, Card, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useReferenceOptions } from '../../../references';
import { useResponsiblePeopleQuery } from '../../api/responsible-people-api';
import { AssignPersonModal } from '../../ui/AssignPersonModal';
import { LocationAssignedPeople } from '../../ui/LocationAssignedPeople';

const locationRoute = getRouteApi('/settings/locations/$locationId');

export function LocationPage() {
  const { locationId } = locationRoute.useParams();
  const locations = useReferenceOptions('LOCATION');
  // Той самий кешований перелік, що читають картка особи й таблиця осіб: закріплення — це `locationIds` особи.
  const people = useResponsiblePeopleQuery({ includeInactive: true });
  const [isAssigning, setIsAssigning] = useState(false);

  // Екран, до якого заходять зі списку місць: назад — у цей список (§6 renderer.md).
  const header = { backTo: '/settings', backSearch: { tab: 'locations' } } as const;
  if (locations.isLoading || people.isLoading) {
    return <Page title="Місце зберігання" {...header}><LoadingState description="Завантаження місця зберігання…" /></Page>;
  }
  const loadFailure = locations.isError ? locations.error : people.isError ? people.error : null;
  if (loadFailure) {
    return (
      <Page title="Місце зберігання" {...header}>
        <AlertState description={publicErrorOf(loadFailure, 'Не вдалося завантажити місце зберігання')?.message} />
      </Page>
    );
  }
  const location = locations.data?.find((candidate) => candidate.id === locationId) ?? null;
  if (!location) return <Page title="Місце зберігання" {...header}><EmptyState description="Місце зберігання не знайдено" /></Page>;

  const everyone = people.data ?? [];
  const assigned = everyone.filter((person) => person.locationIds.includes(locationId));
  const candidates = everyone.filter((person) => person.isActive && !person.locationIds.includes(locationId));

  return (
    <Page
      title={location.name}
      subtitle={
        <Space size="small" wrap>
          {location.isActive ? <Tag color="success">Активне</Tag> : <Tag>Неактивне</Tag>}
          <span>Картка місця зберігання</span>
        </Space>
      }
      {...header}
      actions={location.isActive ? <Button type="primary" onClick={() => setIsAssigning(true)}>Закріпити особу</Button> : null}
    >
      <Card>
        <Typography.Paragraph type="secondary">
          Закріплені особи показуються першими, коли в операції обирають особу для цього місця. На залишки й проведення закріплення не впливає.
        </Typography.Paragraph>
        <LocationAssignedPeople locationId={locationId} people={assigned} />
      </Card>
      <AssignPersonModal locationId={locationId} candidates={candidates} open={isAssigning} onClose={() => setIsAssigning(false)} />
    </Page>
  );
}
