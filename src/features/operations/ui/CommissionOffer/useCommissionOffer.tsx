import { useNavigate } from '@tanstack/react-router';
import { App as AntdApp, Button } from 'antd';
import type { PostedOperationDto } from '../../../../shared/operations/contract';
import { commissionOfferSearch } from '../../model/operation-create-search-params';

/**
 * After a posted movement, the offer «Ввести отримане в експлуатацію?» (share spec
 * §5.2). The message outlives the screen that showed it, so navigation is the message's own action,
 * not an event it would return to the page.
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
      description:
        'Відкриється форма з усіма отриманими на зберігання позиціями та їхніми кількостями. Перевірте дату й проведіть введення.',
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
