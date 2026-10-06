import type { MovementPrimitive } from '../../domain/movement';
import type { OperationState } from '../../domain/operations';
import type { Page } from './catalog-repositories';

/** Тризначний стан: журнал є єдиним місцем, де видно чернетку (§8.3). */
export type OperationStateFilter = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalQuery = {
  readonly operationTypeId?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly state?: OperationStateFilter;
  readonly editedOnly?: boolean;
  readonly limit?: number;
  readonly offset?: number;
};

/**
 * Рядок журналу. Рядків майна не несе навмисно (рішення 43): §8 забороняє
 * посилання всередині рядка, який сам є посиланням на картку операції.
 */
export type OperationJournalRowDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lineCount: number;
  readonly editedAt: string | null;
  readonly tags: readonly string[];
};

/**
 * Рядок картки. Ідентифікатор поруч із назвою — вимога §8: кожна згадка майна
 * є посиланням. Залишки — поточні, за комбінацією «номер + місце + особа»;
 * `null` там, де примітив цього боку не має (docs/rules/backend.md §5).
 * Для проведеної операції вплив є історичним знімком у фактичному порядку
 * `posted_at`: «до» — fold попередніх проведених рухів, «після» — він разом із
 * цією операцією. Для чернетки «до» — поточна проєкція, а «після» — прогноз
 * проведення (§4.6).
 */
export type OperationQuantityImpactDto = {
  readonly beforeMilli: number;
  readonly changeMilli: number;
  readonly afterMilli: number;
};

export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Запуск частки джерела, як його несе рядок операції; `null` — на зберіганні. Форма
   * редагування чернетки відкривається з тією самою часткою. */
  readonly serviceOperationId: string | null;
  /** Дата запуску частки сторони; `null` — частка на зберіганні або сторони немає. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
  readonly sourceQuantityImpact: OperationQuantityImpactDto | null;
  readonly destinationQuantityImpact: OperationQuantityImpactDto | null;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  /**
   * Ідентифікатори поруч із назвами — те саме правило, що дало `inventoryItemId`
   * рядкам картки (docs/rules/backend.md §5). Тут вони потрібні не для посилання:
   * форма редагування §7.2 наповнюється з цієї картки, а назва місця не обирає
   * значення поля.
   */
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly documentTypeId: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lines: readonly OperationCardLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly tags: readonly string[];
};

/** Тримач, для якого рахується доступність: та сама трійка, що й у проєкції. */
export type AvailableBalanceQuery = {
  readonly inventoryItemIds: readonly string[];
  readonly locationId: string;
  readonly personId: string | null;
};

/**
 * По рядку на додатну частку тримача. Рядка немає там, де залишок частки
 * нульовий: «немає рядка» і нуль — той самий стан обліку. Порядок: номер,
 * `servedSince` (`null` — на зберіганні — першим).
 */
export type AvailableBalanceDto = {
  readonly inventoryItemId: string;
  readonly serviceOperationId: string | null;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/** Місце, з якого звужується вибір особи сторони вибуття. */
export type SourcePeopleQuery = { readonly locationId: string };

/** Лише читання. Записувальний бік — `OperationRepository`, і вони не змішуються. */
export interface OperationQueryRepository {
  list(query: OperationJournalQuery): Promise<Page<OperationJournalRowDto>>;
  getCard(operationId: string): Promise<OperationCardDto | null>;
  availableBalances(query: AvailableBalanceQuery): Promise<readonly AvailableBalanceDto[]>;
  /** Особи з додатним залишком у місці, за зростанням ідентифікатора; залишки без особи не рахуються. */
  sourcePeople(query: SourcePeopleQuery): Promise<readonly string[]>;
}
