import { Button, Tooltip } from 'antd';
import type { CatalogRecordKind } from '../../../../shared/references/contract';
import { useReferenceDeleteItem } from '../../model/use-reference-delete-item';

type ReferenceDeleteButtonProps = {
  readonly kind: CatalogRecordKind;
  readonly record: { readonly id: string; readonly name: string };
  readonly onDeleted: () => Promise<void> | void;
};

/**
 * The «Видалити» button of a record's card page. Disabled while the record is used, with the reason
 * as a tooltip; for an unused record the tooltip says it can be deleted and the click asks to
 * confirm. `onDeleted` runs once the record is gone, typically to leave the card.
 */
export function ReferenceDeleteButton({ kind, record, onDeleted }: ReferenceDeleteButtonProps) {
  const deletion = useReferenceDeleteItem({ kind, record, onDeleted: async () => onDeleted() });
  return (
    <Tooltip title={deletion.reason ?? 'Запис не використовується, тому його можна видалити'}>
      <Button
        danger
        disabled={!deletion.canDelete}
        loading={deletion.isDeleting}
        onClick={deletion.confirm}
      >
        Видалити
      </Button>
    </Tooltip>
  );
}
