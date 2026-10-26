import { getRouteApi } from '@tanstack/react-router';
import { App as AntdApp, Button, Card, Popconfirm, Space, Tag } from 'antd';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import {
  ReferenceDeleteButton,
  referenceCopy,
  useDeactivateReference,
  useReferenceOptions,
} from '../../../references';
import { useResponsiblePeopleQuery } from '../../api/responsible-people-api';
import { LocationDetails } from '../../ui/LocationDetails';
import { LocationForm } from '../../ui/LocationForm';
import { formatDateTime } from '../../../../renderer/lib/format-date';

const locationRoute = getRouteApi('/settings/locations/$locationId');

export function LocationPage() {
  const { locationId } = locationRoute.useParams();
  const { mode } = locationRoute.useSearch();
  const navigate = locationRoute.useNavigate();
  const { notification } = AntdApp.useApp();
  const deactivation = useDeactivateReference('LOCATION');
  const locations = useReferenceOptions('LOCATION');
  // The same cached list that the person card and the people table read: an assignment is the person's `locationIds`.
  const people = useResponsiblePeopleQuery({ includeInactive: true });

  const header = { backTo: '/settings', backSearch: { tab: 'locations' } } as const;
  if (locations.isLoading || people.isLoading) {
    return (
      <Page title="Місце зберігання" {...header}>
        <LoadingState description="Завантаження місця зберігання…" />
      </Page>
    );
  }
  const loadFailure = locations.isError ? locations.error : people.isError ? people.error : null;
  if (loadFailure) {
    return (
      <Page title="Місце зберігання" {...header}>
        <AlertState
          description={
            publicErrorOf(loadFailure, 'Не вдалося завантажити місце зберігання')?.message
          }
        />
      </Page>
    );
  }
  const location = locations.data?.find((candidate) => candidate.id === locationId) ?? null;
  if (!location)
    return (
      <Page title="Місце зберігання" {...header}>
        <EmptyState description="Місце зберігання не знайдено" />
      </Page>
    );

  const everyone = people.data ?? [];
  const assigned = everyone.filter((person) => person.locationIds.includes(locationId));
  const showView = () => void navigate({ search: (current) => ({ ...current, mode: 'view' }) });

  async function deactivate(): Promise<void> {
    try {
      await deactivation.mutateAsync(locationId);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  return (
    <Page
      stickyHeader={false}
      title={location.name}
      subtitle={
        <Space size="small" wrap>
          {location.isActive ? <Tag color="success">Активне</Tag> : <Tag>Неактивне</Tag>}
          <span>
            {mode === 'edit' ? 'Редагування' : 'Картка місця зберігання'} · оновлено{' '}
            {formatDateTime(location.updatedAt)}
          </span>
        </Space>
      }
      {...header}
      actions={
        mode === 'view' ? (
          <>
            {location.isActive ? (
              <Popconfirm
                title={`Деактивувати «${location.name}»?`}
                description={referenceCopy.LOCATION.deactivateConfirm}
                okText="Деактивувати"
                cancelText="Скасувати"
                onConfirm={() => void deactivate()}
              >
                <Button danger loading={deactivation.isPending}>
                  Деактивувати
                </Button>
              </Popconfirm>
            ) : null}
            <ReferenceDeleteButton
              kind="LOCATION"
              record={location}
              onDeleted={() => navigate({ to: '/settings', search: { tab: 'locations' } })}
            />
            <Button
              type="primary"
              onClick={() => void navigate({ search: (current) => ({ ...current, mode: 'edit' }) })}
            >
              Редагувати
            </Button>
          </>
        ) : null
      }
    >
      {mode === 'edit' ? (
        <Card>
          <LocationForm
            location={location}
            people={everyone}
            onSaved={showView}
            onCancel={showView}
          />
        </Card>
      ) : (
        <LocationDetails location={location} assigned={assigned} />
      )}
    </Page>
  );
}
