import type { InventorySummaryDto } from '../../../../shared/contracts';
import styles from './ShareOptionContent.module.css';

/**
 * Картка у списку: номер виділено, бо саме за ним шукають. Праворуч — кількість, коли картка
 * сама є варіантом, або зведення часток, коли вона заголовок групи. `state` — стан єдиної
 * введеної частки, згорнутої в запис картки: другим рядком під назвою, щоб довга назва не
 * ділила ширину з ним; частка на зберіганні мітки не має.
 */
export function CardOptionContent({
  summary,
  state,
  aside,
  note,
}: {
  readonly summary: InventorySummaryDto;
  readonly state: string | null;
  readonly aside: string | null;
  readonly note: string | null;
}) {
  const line = (
    <div className={styles.card}>
      <span className={styles.number}>{summary.inventoryNumber}</span>
      <span className={styles.name}>{summary.name}</span>
      {note === null ? null : <span className={styles.note}>{note}</span>}
      {aside === null ? null : <span className={styles.aside}>{aside}</span>}
    </div>
  );
  if (state === null) {
    return line;
  }
  return (
    <div>
      {line}
      <div className={styles.meta}>
        <span className={styles.marker} data-state="service" aria-hidden="true" />
        {state}
      </div>
    </div>
  );
}

export type ShareMarkerState = 'storage' | 'service';

/** Частка під карткою: позначка стану, стан і дата, кількість праворуч. */
export function ShareOptionContent({
  state,
  text,
  quantity,
  note,
}: {
  readonly state: ShareMarkerState;
  readonly text: string;
  readonly quantity: string;
  readonly note: string | null;
}) {
  return (
    <div className={styles.share}>
      <span className={styles.marker} data-state={state} aria-hidden="true" />
      <span className={styles.state}>{text}</span>
      {note === null ? null : <span className={styles.note}>{note}</span>}
      <span className={styles.aside}>{quantity}</span>
    </div>
  );
}

/**
 * Обрана частка в закритому полі: картка займає все місце й обрізається, стан — мітка праворуч
 * тими самими кольорами, що й позначки у списку, тож видно, що обрано саме частку.
 */
export function SelectedShareContent({
  cardLabel,
  state,
  text,
}: {
  readonly cardLabel: string;
  readonly state: ShareMarkerState;
  readonly text: string;
}) {
  return (
    <span className={styles.selected}>
      <span className={styles.selectedCard}>{cardLabel}</span>
      <span className={styles.pill} data-state={state}>
        <span className={styles.marker} data-state={state} aria-hidden="true" />
        {text}
      </span>
    </span>
  );
}
