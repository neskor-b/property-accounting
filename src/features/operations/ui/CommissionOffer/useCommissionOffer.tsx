import { useNavigate } from '@tanstack/react-router';
import { App as AntdApp, Button } from 'antd';
import type { PostedOperationDto } from '../../../../shared/contracts';
import { commissionOfferSearch } from '../../model/operation-create-search-params';

/**
 * Після проведеного переміщення — пропозиція «Ввести отримане в експлуатацію?» (спека часток
 * §5.2). Повідомлення живе довше за екран, що його показав, тож перехід — власна дія
 * повідомлення, а не подія, яку він повертав би сторінці.
 */
export function useCommissionOffer() {
  const { notification } = AntdApp.useApp();
  const navigate = useNavigate();

  return function offerCommission(posted: PostedOperationDto): void {
    const search = commissionOfferSearch(posted);
    if (search === null) {
      return;
    }
    const key = `commission-offer-${posted.id}`;
    notification.info({
      key,
      title: 'Ввести отримане в експлуатацію?',
      description: 'Відкриється форма з усіма отриманими на зберігання позиціями та їхніми кількостями. Перевірте дату й проведіть введення.',
      duration: false,
      actions: (
        <Button
          type="primary"
          size="small"
          onClick={() => {
            notification.destroy(key);
            void navigate({ to: '/operations/new', search });
          }}
        >
          Підготувати введення
        </Button>
      ),
    });
  };
}
