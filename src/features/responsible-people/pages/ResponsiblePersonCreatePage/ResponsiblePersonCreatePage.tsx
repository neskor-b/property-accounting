import { useNavigate } from '@tanstack/react-router';
import { Card } from 'antd';
import { Page } from '../../../../renderer/lib/components';
import { ResponsiblePersonForm } from '../../ui/ResponsiblePersonForm';

export function ResponsiblePersonCreatePage() {
  const navigate = useNavigate();
  const toList = () => void navigate({ to: '/settings', search: { tab: 'persons' } });

  return (
    <Page
      title="Додати особу"
      subtitle="Нова відповідальна особа та її реквізити"
      backTo="/settings"
      backSearch={{ tab: 'persons' }}
    >
      <Card>
        <ResponsiblePersonForm
          person={null}
          onSaved={(personId) =>
            void navigate({ to: '/settings/people/$personId', params: { personId } })
          }
          onCancel={toList}
        />
      </Card>
    </Page>
  );
}
