import { useNavigate } from '@tanstack/react-router';
import { AlertState, LoadingState, Page } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { usePersonAttributesQuery } from '../../api/responsible-people-api';
import { ResponsiblePersonForm } from '../../ui/ResponsiblePersonForm';

export function ResponsiblePersonCreatePage() {
  const navigate = useNavigate();
  const attributes = usePersonAttributesQuery();
  const toList = () => void navigate({ to: '/settings', search: { tab: 'persons' } });

  return (
    // Екран, до якого заходять зі списку осіб: назад — у цей список (§6 renderer.md).
    <Page title="Додати особу" subtitle="Нова відповідальна особа та її реквізити" backTo="/settings" backSearch={{ tab: 'persons' }}>
      {attributes.isLoading ? <LoadingState description="Завантаження реквізитів…" /> : null}
      {attributes.isError ? <AlertState description={publicErrorOf(attributes.error, 'Не вдалося завантажити реквізити осіб')?.message} /> : null}
      {attributes.isSuccess ? (
        <ResponsiblePersonForm
          person={null}
          attributes={attributes.data.filter((attribute) => attribute.isActive)}
          onSaved={(personId) => void navigate({ to: '/settings/people/$personId', params: { personId } })}
          onCancel={toList}
        />
      ) : null}
    </Page>
  );
}
