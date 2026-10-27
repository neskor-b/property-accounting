import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import styles from './ShareOptionContent.module.css';

/**
 * A card in the list: the number is highlighted because that is what people search by. On the right, the quantity when the card
 * is itself an option, or the shares summary when it is a group header. `state` is the state of the single
 * commissioned share folded into the card entry: on a second line under the name, so a long name does not
 * share the width with it; a share in storage has no label.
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
      <span className={styles.number}>{summary.nomenclatureNumber}</span>
      <span className={styles.name}>{summary.name}</span>
      {summary.inventoryNumber === null ? null : (
        <span className={styles.note}>інв. № {summary.inventoryNumber}</span>
      )}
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

/** A share under the card: a state marker, the state and date, the quantity on the right. */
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
 * The chosen share in a closed field: the card takes all the space and is truncated, the state is a label on the right
 * in the same colours as the markers in the list, so it is visible that exactly a share is chosen.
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
