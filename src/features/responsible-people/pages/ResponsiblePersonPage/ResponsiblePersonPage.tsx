import { getRouteApi } from '@tanstack/react-router';
import { App as AntdApp, Button, Popconfirm, Space, Tag } from 'antd';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { referenceCopy } from '../../../references';
import { useDeactivateResponsiblePerson, usePersonAttributesQuery, useResponsiblePeopleQuery } from '../../api/responsible-people-api';
import { ResponsiblePersonDetails } from '../../ui/ResponsiblePersonDetails';
import { ResponsiblePersonForm } from '../../ui/ResponsiblePersonForm';
import { formatDateTime } from '../../../../renderer/lib/format-date';

const personRoute = getRouteApi('/settings/people/$personId');

export function ResponsiblePersonPage() {
  const { personId } = personRoute.useParams();
  const { mode } = personRoute.useSearch();
  const navigate = personRoute.useNavigate();
  const { notification } = AntdApp.useApp();
  // Той самий кешований перелік, що читає таблиця: осіб десятки, окремий канал читання однієї був би другим шляхом до тих самих даних.
  const people = useResponsiblePeopleQuery({ includeInactive: true });
  const attributes = usePersonAttributesQuery();
  const deactivation = useDeactivateResponsiblePerson();
  const person = people.data?.find((candidate) => candidate.id === personId) ?? null;

  // Екран, до якого заходять зі списку осіб: назад — у цей список (§6 renderer.md).
  const header = { backTo: '/settings', backSearch: { tab: 'persons' } } as const;
  if (people.isLoading || attributes.isLoading) {
    return <Page title="Відповідальна особа" {...header}><LoadingState description="Завантаження особи…" /></Page>;
  }
  const loadFailure = people.isError ? people.error : attributes.isError ? attributes.error : null;
  if (loadFailure) {
    return (
      <Page title="Відповідальна особа" {...header}>
        <AlertState description={publicErrorOf(loadFailure, 'Не вдалося завантажити особу')?.message} />
      </Page>
    );
  }
  if (!person) return <Page title="Відповідальна особа" {...header}><EmptyState description="Особу не знайдено" /></Page>;

  const allAttributes = attributes.data ?? [];
  const showView = () => void navigate({ search: (current) => ({ ...current, mode: 'view' }) });

  async function deactivate(): Promise<void> {
    try {
      await deactivation.mutateAsync(personId);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  return (
    <Page
      title={person.name}
      subtitle={
        <Space size="small" wrap>
          {person.isActive ? <Tag color="success">Активна</Tag> : <Tag>Неактивна</Tag>}
          <span>{mode === 'edit' ? 'Редагування' : 'Картка відповідальної особи'} · оновлено {formatDateTime(person.updatedAt)}</span>
        </Space>
      }
      {...header}
      actions={mode === 'view' ? (
        <>
          {person.isActive ? (
            <Popconfirm
              title={`Деактивувати «${person.name}»?`}
              description={referenceCopy.RESPONSIBLE_PERSON.deactivateConfirm}
              okText="Деактивувати"
              cancelText="Скасувати"
              onConfirm={() => void deactivate()}
            >
              <Button danger loading={deactivation.isPending}>Деактивувати</Button>
            </Popconfirm>
          ) : null}
          <Button type="primary" onClick={() => void navigate({ search: (current) => ({ ...current, mode: 'edit' }) })}>Редагувати</Button>
        </>
      ) : null}
    >
      {mode === 'edit' ? (
        <ResponsiblePersonForm
          person={person}
          attributes={allAttributes.filter((attribute) => attribute.isActive)}
          onSaved={showView}
          onCancel={showView}
        />
      ) : (
        <ResponsiblePersonDetails person={person} attributes={allAttributes} />
      )}
    </Page>
  );
}
