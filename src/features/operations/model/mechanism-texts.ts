import type { MovementPrimitive } from '../../../shared/operations/movement';

/** One balance column of the lines table: which holder it shows, its title and its cell label. */
export type BalanceSide = {
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly columnTitle: string;
  readonly cellLabel: string;
};

/** Every user-facing text of the operation wizard that depends on the mechanism. */
export type MechanismTexts = {
  readonly dateLabel: string;
  readonly holderCardTitle: string;
  readonly holderHint: string;
  readonly sourceHeading: string;
  readonly destinationHeading: string;
  readonly linesTitle: string;
  readonly quantityColumn: string;
  readonly quantityAriaLabel: string;
  readonly balanceSides: readonly BalanceSide[];
  readonly postAction: string;
  readonly draftHint: string;
  readonly postConfirm: string;
  readonly cardMovementTitle: string;
  readonly sourceSideLabel: string;
  readonly destinationSideLabel: string;
  /** The holder has no balance of the line's item. */
  readonly holderLacksItem: string;
  readonly noEligibleShareMessage: string | null;
  /** The line field's notice when the holder has nothing this mechanism can take. */
  readonly emptyHolderMessage: string;
  /** The action that adds every share the mechanism can take from the holder; `null` without a source holder. */
  readonly addAllSharesAction: string | null;
};

const movementTexts = {
  dateLabel: 'Дата операції',
  holderCardTitle: 'Рух майна',
  holderHint: 'Вкажіть місце та відповідальну особу, звідки майно вибуває або куди надходить.',
  sourceHeading: 'Вибуває з',
  destinationHeading: 'Надходить до',
  linesTitle: 'Майно в операції',
  quantityColumn: 'Кількість',
  quantityAriaLabel: 'Кількість в операції',
  postAction: 'Провести операцію',
  draftHint:
    'Чернетку можна редагувати й видаляти, залишків вона не змінює. Проведена операція змінює залишки й далі незмінна.',
  postConfirm: 'Операція вплине на залишки одразу після проведення.',
  cardMovementTitle: 'Рух майна',
  sourceSideLabel: 'Сторона вибуття',
  destinationSideLabel: 'Сторона надходження',
  holderLacksItem:
    'Цього майна немає у вибраного джерела. Виберіть інше майно або змініть джерело.',
  noEligibleShareMessage: null,
  emptyHolderMessage: 'У вибраного джерела немає доступного майна.',
  addAllSharesAction: 'Додати все майно джерела',
} satisfies Omit<MechanismTexts, 'balanceSides'>;

const serviceStateTexts = {
  holderCardTitle: 'Стан майна',
  holderHint:
    'Змінюється стан майна. Місце, відповідальна особа та загальна кількість залишаються тими самими.',
  sourceHeading: 'Місце та відповідальна особа',
  draftHint:
    'Чернетка не змінює стан майна. Проведення одразу змінить стан зазначеної кількості; проведену операцію редагувати не можна.',
  postConfirm:
    'Стан зазначеної кількості майна зміниться одразу. Місце та відповідальна особа залишаться тими самими.',
  cardMovementTitle: 'Зміна стану майна',
  holderLacksItem:
    'Цього майна немає у вибраному місці та особи. Виберіть інше майно або змініть місце чи особу.',
} satisfies Partial<MechanismTexts>;

const table: Readonly<Record<MovementPrimitive, MechanismTexts>> = {
  INCOMING: {
    ...movementTexts,
    addAllSharesAction: null,
    balanceSides: [{ holder: 'DESTINATION', columnTitle: 'Залишок', cellLabel: 'Залишок:' }],
  },
  TRANSFER: {
    ...movementTexts,
    sourceHeading: 'Звідки',
    destinationHeading: 'Куди',
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'У джерела', cellLabel: 'У джерела:' },
      { holder: 'DESTINATION', columnTitle: 'В отримувача', cellLabel: 'В отримувача:' },
    ],
  },
  OUTGOING: {
    ...movementTexts,
    balanceSides: [{ holder: 'SOURCE', columnTitle: 'Залишок', cellLabel: 'Залишок:' }],
  },
  COMMISSION: {
    ...movementTexts,
    ...serviceStateTexts,
    dateLabel: 'Дата введення в експлуатацію',
    linesTitle: 'Майно до введення в експлуатацію',
    quantityColumn: 'Кількість до введення',
    quantityAriaLabel: 'Кількість до введення',
    postAction: 'Провести введення в експлуатацію',
    sourceSideLabel: 'На зберіганні',
    destinationSideLabel: 'В експлуатації',
    noEligibleShareMessage:
      'У вибраному місці та відповідальної особи немає цього майна на зберіганні',
    emptyHolderMessage: 'У вибраного тримача немає майна на зберіганні.',
    addAllSharesAction: 'Додати все майно на зберіганні',
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'На зберіганні', cellLabel: 'На зберіганні:' },
      { holder: 'DESTINATION', columnTitle: 'Нове введення', cellLabel: 'Нове введення:' },
    ],
  },
  DECOMMISSION: {
    ...movementTexts,
    ...serviceStateTexts,
    dateLabel: 'Дата повернення на зберігання',
    linesTitle: 'Майно до повернення на зберігання',
    quantityColumn: 'Кількість до повернення',
    quantityAriaLabel: 'Кількість до повернення',
    postAction: 'Провести повернення на зберігання',
    sourceSideLabel: 'В експлуатації — вибране введення',
    destinationSideLabel: 'На зберіганні',
    noEligibleShareMessage:
      'У вибраному місці та відповідальної особи немає цього майна в експлуатації',
    emptyHolderMessage: 'У вибраного тримача немає майна в експлуатації.',
    addAllSharesAction: 'Додати все майно в експлуатації',
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'У введенні', cellLabel: 'У введенні:' },
      { holder: 'DESTINATION', columnTitle: 'На зберіганні', cellLabel: 'На зберіганні:' },
    ],
  },
};

const noMechanismTexts: MechanismTexts = {
  ...movementTexts,
  addAllSharesAction: null,
  balanceSides: [],
};

/**
 * Every user-facing text that depends on the movement mechanism, in one exhaustive table.
 * `mechanismTexts(null)` is the wizard before an operation type is chosen: movement wording and
 * no balance columns. `noEligibleShareMessage` is `null` when every share of the holder is
 * eligible (movement mechanisms). Mechanism-independent texts stay with the component.
 */
export function mechanismTexts(primitive: MovementPrimitive | null): MechanismTexts {
  return primitive === null ? noMechanismTexts : table[primitive];
}
