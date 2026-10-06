import { Form, Select, Typography } from 'antd';
import { useEffect } from 'react';
import type { AvailableBalanceDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatShareOption } from '../../lib/format-share';
import { changesServiceState, eligibleShares, lineLaunch } from '../../model/mechanism-sides';

type OperationShareFieldProps = {
  readonly id: string;
  readonly primitive: MovementPrimitive | null;
  /** Усі частки номера рядка в тримача джерела; `null` — їх ще не прочитано. */
  readonly itemShares: readonly AvailableBalanceDto[] | null;
  readonly unit: string;
  readonly value: string;
  readonly onChange: (serviceOperationId: string) => void;
  readonly error: string | undefined;
};

const noEligibleShareMessage: Partial<Record<MovementPrimitive, string>> = {
  COMMISSION: 'У тримача немає цього майна на зберіганні',
  DECOMMISSION: 'У тримача немає цього майна в експлуатації',
};

/**
 * Поле «Частка» рядка (спека часток §5.2). Одна придатна частка обирається сама й
 * показується текстом; майно без експлуатації в русі виглядає як раніше — без поля взагалі.
 */
export function OperationShareField({
  id,
  primitive,
  itemShares,
  unit,
  value,
  onChange,
  error,
}: OperationShareFieldProps) {
  const shares = itemShares === null ? null : eligibleShares(primitive, itemShares);
  const selectedLaunch = lineLaunch(primitive, value) ?? '';
  const soleLaunch = shares?.length === 1 ? shares[0]?.serviceOperationId ?? null : null;

  // Частки тримача приходять запитом уже після вибору номера (docs/rules/renderer.md §8):
  // єдина придатна частка в експлуатації підставляється, щойно стає відомою. Порожнє поле
  // означає «на зберіганні», тож обрану користувачем або збережену в чернетці частку ефект
  // не перезаписує.
  useEffect(() => {
    if (value === '' && soleLaunch !== null) {
      onChange(soleLaunch);
    }
  }, [onChange, soleLaunch, value]);

  // Помилка схеми (повернення без частки) видна в кожній гілці, не лише поруч із полем вибору.
  const errorText = error ? <Typography.Text type="danger">{error}</Typography.Text> : null;

  if (shares === null) {
    return errorText;
  }

  if (shares.length === 0) {
    const message = error ?? (primitive === null ? undefined : noEligibleShareMessage[primitive]);
    return message ? <Typography.Text type="danger">{message}</Typography.Text> : null;
  }

  const selectedShare = shares.find((share) => (share.serviceOperationId ?? '') === selectedLaunch);
  if (shares.length === 1 && selectedShare !== undefined) {
    if (selectedShare.serviceOperationId === null && !changesServiceState(primitive)) {
      return errorText;
    }
    return (
      <>
        <Typography.Text type="secondary">{`Частка: ${formatShareOption(selectedShare, unit)}`}</Typography.Text>
        {errorText}
      </>
    );
  }

  // Сюди доходить лише рядок, що потребує вибору: кілька придатних часток або збережена
  // частка, якої вже немає.
  const selectionMessage =
    selectedShare !== undefined
      ? undefined
      : selectedLaunch !== ''
        ? 'Цієї частки вже немає в тримача'
        : 'Оберіть частку';
  const message = error ?? selectionMessage;

  return (
    <Form.Item
      validateStatus={message ? 'error' : ''}
      help={message}
      style={{ marginBottom: 0, marginTop: 8 }}
    >
      <Select
        id={id}
        aria-label="Частка"
        prefix="Частка"
        placeholder="Оберіть частку"
        value={selectedShare === undefined ? undefined : selectedLaunch}
        onChange={(next: string) => onChange(next)}
        options={shares.map((share) => ({
          value: share.serviceOperationId ?? '',
          label: formatShareOption(share, unit),
        }))}
      />
    </Form.Item>
  );
}
