import { getRouteApi } from '@tanstack/react-router';
import { Button, Space, Tag } from 'antd';
import dayjs from 'dayjs';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useReferenceOptions } from '../../../references';
import { useResponsiblePeopleQuery } from '../../api/responsible-people-api';
import { LocationDetails } from '../../ui/LocationDetails';
import { LocationForm } from '../../ui/LocationForm';

const locationRoute = getRouteApi('/settings/locations/$locationId');

export function LocationPage() {
  const { locationId } = locationRoute.useParams();
  const { mode } = locationRoute.useSearch();
  const navigate = locationRoute.useNavigate();
  const locations = useReferenceOptions('LOCATION');
  // Той самий кешований перелік, що читають картка особи й таблиця осіб: закріплення — це `locationIds` особи.
  const people = useResponsiblePeopleQuery({ includeInactive: true });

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
  const showView = () => void navigate({ search: (current) => ({ ...current, mode: 'view' }) });

  return (
    <Page
      title={location.name}
      subtitle={
        <Space size="small" wrap>
          {location.isActive ? <Tag color="success">Активне</Tag> : <Tag>Неактивне</Tag>}
          <span>{mode === 'edit' ? 'Редагування' : 'Картка місця зберігання'} · оновлено {dayjs(location.updatedAt).format('DD.MM.YYYY HH:mm')}</span>
        </Space>
      }
      {...header}
      actions={mode === 'view' ? (
        <Button type="primary" onClick={() => void navigate({ search: (current) => ({ ...current, mode: 'edit' }) })}>Редагувати</Button>
      ) : null}
    >
      {mode === 'edit' ? (
        <LocationForm location={location} onSaved={showView} onCancel={showView} />
      ) : (
        <LocationDetails location={location} assigned={assigned} candidates={candidates} />
      )}
    </Page>
  );
}
