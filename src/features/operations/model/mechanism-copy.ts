import type { MovementPrimitive } from '../../../shared/schemas';

/** One balance column of the lines table: which holder it shows, its title and its cell label. */
export type BalanceSide = {
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly columnTitle: string;
  readonly cellLabel: string;
};

/** Every user-facing text of the operation wizard that depends on the mechanism. */
export type MechanismCopy = {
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
};

const movementCopy = {
  dateLabel: 'Дата операції',
  holderCardTitle: 'Рух майна',
  holderHint:
    'Вкажіть місце та відповідальну особу, звідки майно вибуває або куди надходить.',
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
} satisfies Omit<MechanismCopy, 'balanceSides'>;

const serviceStateCopy = {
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
} satisfies Partial<MechanismCopy>;

const table: Readonly<Record<MovementPrimitive, MechanismCopy>> = {
  INCOMING: {
    ...movementCopy,
    balanceSides: [{ holder: 'DESTINATION', columnTitle: 'Залишок', cellLabel: 'Залишок:' }],
  },
  TRANSFER: {
    ...movementCopy,
    sourceHeading: 'Звідки',
    destinationHeading: 'Куди',
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'У джерела', cellLabel: 'У джерела:' },
      { holder: 'DESTINATION', columnTitle: 'В отримувача', cellLabel: 'В отримувача:' },
    ],
  },
  OUTGOING: {
    ...movementCopy,
    balanceSides: [{ holder: 'SOURCE', columnTitle: 'Залишок', cellLabel: 'Залишок:' }],
  },
  COMMISSION: {
    ...movementCopy,
    ...serviceStateCopy,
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
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'На зберіганні', cellLabel: 'На зберіганні:' },
      { holder: 'DESTINATION', columnTitle: 'Нове введення', cellLabel: 'Нове введення:' },
    ],
  },
  DECOMMISSION: {
    ...movementCopy,
    ...serviceStateCopy,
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
    balanceSides: [
      { holder: 'SOURCE', columnTitle: 'У введенні', cellLabel: 'У введенні:' },
      { holder: 'DESTINATION', columnTitle: 'На зберіганні', cellLabel: 'На зберіганні:' },
    ],
  },
};

const noMechanismCopy: MechanismCopy = { ...movementCopy, balanceSides: [] };

/**
 * Every user-facing text that depends on the movement mechanism, in one exhaustive table.
 * `mechanismCopy(null)` is the wizard before an operation type is chosen: movement wording and
 * no balance columns. `noEligibleShareMessage` is `null` when every share of the holder is
 * eligible (movement mechanisms). Mechanism-independent copy stays with the component.
 */
export function mechanismCopy(primitive: MovementPrimitive | null): MechanismCopy {
  return primitive === null ? noMechanismCopy : table[primitive];
}
