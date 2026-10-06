import dayjs from 'dayjs';
import { Form, Select, Typography } from 'antd';
import { useEffect } from 'react';
import type { AvailableBalanceDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatShareOption } from '../../lib/format-share';
import { eligibleShares, lineLaunch, UNSELECTED_SHARE } from '../../model/mechanism-sides';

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
  COMMISSION: 'У вибраному місці та відповідальної особи немає цього майна на зберіганні',
  DECOMMISSION: 'У вибраному місці та відповідальної особи немає цього майна в експлуатації',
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
  const needsSelection = value === UNSELECTED_SHARE;
  const selectedLaunch = needsSelection ? UNSELECTED_SHARE : (lineLaunch(primitive, value) ?? '');
  const soleLaunch = shares?.length === 1 ? (shares[0]?.serviceOperationId ?? null) : null;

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

  function optionLabel(share: AvailableBalanceDto): string {
    const sameDate = (shares ?? [])
      .filter((candidate) => candidate.servedSince === share.servedSince)
      .sort((left, right) =>
        (left.serviceOperationId ?? '').localeCompare(right.serviceOperationId ?? ''),
      );
    const index = sameDate.findIndex(
      (candidate) => candidate.serviceOperationId === share.serviceOperationId,
    );
    return `${formatShareOption(share, unit)}${sameDate.length > 1 ? ` · запис ${index + 1} з ${sameDate.length} за цю дату` : ''}`;
  }

  const selectedShare = shares.find((share) => (share.serviceOperationId ?? '') === selectedLaunch);
  if (shares.length === 1 && selectedShare !== undefined) {
    if (selectedShare.serviceOperationId === null) {
      return errorText;
    }
    return (
      <>
        <Typography.Text type="secondary">
          {selectedShare.servedSince
            ? `Введено ${dayjs(selectedShare.servedSince).format('DD.MM.YYYY')}`
            : 'Введення без дати'}
        </Typography.Text>
        {errorText}
      </>
    );
  }

  // Сюди доходить лише рядок, що потребує вибору: кілька придатних часток або збережена
  // частка, якої вже немає.
  const selectionMessage =
    selectedShare !== undefined
      ? undefined
      : selectedLaunch !== '' && !needsSelection
        ? 'Майна з цим введенням більше немає у вибраному місці та особи'
        : 'Оберіть стан і дату введення';
  const message = error ?? (needsSelection ? undefined : selectionMessage);

  return (
    <Form.Item
      validateStatus={message ? 'error' : ''}
      help={message}
      style={{ marginBottom: 0, marginTop: 8 }}
    >
      <Select
        id={id}
        aria-label="Стан і дата введення"
        prefix="Стан"
        placeholder="Оберіть стан і дату введення"
        value={selectedShare === undefined ? undefined : selectedLaunch}
        onChange={(next: string) => onChange(next)}
        options={shares.map((share) => ({
          value: share.serviceOperationId ?? '',
          label: optionLabel(share),
        }))}
      />
    </Form.Item>
  );
}
