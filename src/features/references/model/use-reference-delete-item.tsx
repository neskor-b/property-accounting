import { App as AntdApp, Typography } from 'antd';
import type { MenuItemType } from 'antd/es/menu/interface';
import { failureNotification, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import type { ReferenceKind, ReferenceLinkDto } from '../../../shared/references/contract';
import { useDeleteReference, useReferenceUsage } from '../api/reference-api';
import { describeReferenceLinks } from '../lib/reference-link-copy';

type DeleteItemState =
  | { readonly status: 'checking' }
  | { readonly status: 'failed' }
  | { readonly status: 'used'; readonly links: readonly ReferenceLinkDto[] }
  | { readonly status: 'unused' };

const deleteFailureTitle = 'Не вдалося видалити довідниковий запис';

function deleteConfirmText(kind: ReferenceKind): string {
  return kind === 'RESPONSIBLE_PERSON'
    ? 'Особу буде видалено назавжди разом із її реквізитами. Її не використовують ні майно, ' +
        'ні документи, ні операції, ні налаштування. Відновити її можна лише з резервної копії.'
    : 'Запис буде видалено назавжди. Його не використовують ні майно, ні документи, ні операції, ' +
        'ні налаштування. Відновити його можна лише з резервної копії.';
}

function explanation(state: DeleteItemState, kind: ReferenceKind): string | null {
  switch (state.status) {
    case 'checking':
      return 'Перевіряємо, чи використовується запис…';
    case 'failed':
      return 'Не вдалося перевірити використання запису';
    case 'used':
      return (
        `Не можна видалити: ${describeReferenceLinks(kind, state.links)}. ` +
        'Деактивуйте запис, щоб прибрати його з нового вибору.'
      );
    case 'unused':
      return null;
  }
}

/**
 * The «Видалити» entry of a catalog record's action menu and the confirmation behind it. The entry is
 * disabled with its reason as a second line until the record is known to be unused; the backend
 * checks again on confirm, so a stale answer only costs a refusal. `onDeleted` lets a feature that
 * keeps its own cache of this kind refresh it after a deletion.
 */
export function useReferenceDeleteItem(input: {
  readonly kind: ReferenceKind;
  readonly record: { readonly id: string; readonly name: string };
  readonly onDeleted?: () => Promise<void>;
}): {
  readonly item: MenuItemType;
  readonly confirm: () => void;
  readonly isDeleting: boolean;
} {
  const { kind, record, onDeleted } = input;
  const { modal, notification } = AntdApp.useApp();
  const usage = useReferenceUsage(kind);
  const deletion = useDeleteReference(kind);

  const links = usage.data?.get(record.id);
  const state: DeleteItemState = usage.isError
    ? { status: 'failed' }
    : usage.data === undefined
      ? { status: 'checking' }
      : links
        ? { status: 'used', links }
        : { status: 'unused' };
  const reason = explanation(state, kind);

  function confirm(): void {
    if (state.status !== 'unused') return;
    modal.confirm({
      title: `Видалити «${record.name}»?`,
      content: deleteConfirmText(kind),
      okText: 'Видалити',
      cancelText: 'Скасувати',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await deletion.mutateAsync(record.id);
          await onDeleted?.();
        } catch (error) {
          const refusal = publicErrorOf(error, deleteFailureTitle);
          notification.error(
            refusal?.code === 'CATALOG_RECORD_IN_USE'
              ? {
                  message: deleteFailureTitle,
                  description: `Запис не можна видалити: ${describeReferenceLinks(kind, refusal.links)}.`,
                }
              : failureNotification(error, deleteFailureTitle),
          );
        }
      },
    });
  }

  return {
    item: {
      key: 'delete',
      danger: true,
      disabled: state.status !== 'unused',
      // A reason makes the entry taller than a menu row; its text wraps inside a fixed width.
      style: reason ? { height: 'auto', paddingBlock: 6 } : undefined,
      label: reason ? (
        <>
          <div>Видалити</div>
          <Typography.Text
            type="secondary"
            style={{ display: 'block', maxWidth: 320, whiteSpace: 'normal', lineHeight: 1.4 }}
          >
            {reason}
          </Typography.Text>
        </>
      ) : (
        'Видалити'
      ),
    },
    confirm,
    isDeleting: deletion.isPending,
  };
}
