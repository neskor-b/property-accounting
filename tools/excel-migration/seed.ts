import type { MovementPrimitive } from '../../src/domain/movement';
import type { MigrationServices } from './migration-services';

export type SeedDocumentType = {
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
};

export type SeedOperationType = {
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly allowedDocumentTypes: readonly string[];
};

export type SeedConfiguration = {
  readonly statuses: readonly string[];
  readonly documentTypes: readonly SeedDocumentType[];
  readonly operationTypes: readonly SeedOperationType[];
};

export type SeedIds = {
  readonly statusIds: ReadonlyMap<string, string>;
  readonly documentTypeIds: ReadonlyMap<string, string>;
  readonly operationTypeIds: ReadonlyMap<string, string>;
};

const paperRequisites = {
  requiresNumber: true,
  requiresDocumentDate: true,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
} as const;

/**
 * Конфігурація обліку як дані міграції, а не дефолти застосунку (рішення 109).
 * Журнали реєстрації в довіднику не заводяться: у джерелах їх немає, а
 * порожній довідник заповниться з форми документа (§8.7).
 */
export const MIGRATION_SEED: SeedConfiguration = {
  statuses: ['Отримано', 'Зареєстровано', 'Виконано'],
  documentTypes: [
    { name: 'Видаткова накладна', causesMovement: true, ...paperRequisites },
    { name: 'Накладна-вимога', causesMovement: true, ...paperRequisites },
    { name: 'Заявка', causesMovement: false, ...paperRequisites },
    { name: 'Акт приймання-передачі', causesMovement: true, ...paperRequisites },
    { name: 'Акт списання', causesMovement: true, ...paperRequisites },
    { name: 'Акт демонтажу', causesMovement: true, ...paperRequisites },
    { name: 'Акт установки', causesMovement: true, ...paperRequisites },
    {
      name: 'Акт прийому-передачі товару',
      causesMovement: false,
      ...paperRequisites,
    },
    { name: 'Роздавальна відомість', causesMovement: true, ...paperRequisites },
    { name: 'Рапорт', causesMovement: true, ...paperRequisites },
  ],
  operationTypes: [
    {
      name: 'Початковий залишок',
      primitive: 'INCOMING',
      basisDocumentRequired: false,
      allowedDocumentTypes: [],
    },
    {
      name: 'Надходження ззовні',
      primitive: 'INCOMING',
      basisDocumentRequired: true,
      allowedDocumentTypes: [
        'Видаткова накладна',
        'Акт приймання-передачі',
        'Рапорт',
      ],
    },
    {
      name: 'Видача в підрозділ',
      primitive: 'TRANSFER',
      basisDocumentRequired: true,
      allowedDocumentTypes: ['Накладна-вимога'],
    },
    {
      name: 'Передача іншій частині',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
      allowedDocumentTypes: ['Акт приймання-передачі'],
    },
    {
      name: 'Списання',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
      allowedDocumentTypes: [
        'Акт списання',
        'Акт демонтажу',
        'Акт установки',
      ],
    },
    {
      name: 'Видача розхідників',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
      allowedDocumentTypes: ['Роздавальна відомість'],
    },
  ],
};

function unwrap<Value>(
  result: { ok: true; value: Value } | { ok: false; error: { message: string } },
  what: string,
): Value {
  if (!result.ok) {
    throw new Error(`${what}: ${result.error.message}`);
  }
  return result.value;
}

function validateStatusNames(statuses: readonly string[]): readonly string[] {
  if (statuses.length === 0) {
    throw new Error('Конфігурація статусів не може бути порожньою');
  }

  const normalized = statuses.map((name) => name.trim());
  if (normalized.some((name) => name.length === 0)) {
    throw new Error('Назва статусу не може бути порожньою');
  }

  const seen = new Set<string>();
  for (const name of normalized) {
    if (seen.has(name)) {
      throw new Error(`Назви статусів мають бути унікальними: «${name}»`);
    }
    seen.add(name);
  }
  return normalized;
}

export async function seedConfiguration(
  services: MigrationServices,
  seed: SeedConfiguration,
): Promise<SeedIds> {
  const statusNames = validateStatusNames(seed.statuses);
  const statusIds = new Map<string, string>();
  for (const name of statusNames) {
    const created = unwrap(
      await services.references.create('STATUS', name),
      `статус «${name}»`,
    );
    statusIds.set(name, created.id);
  }

  const route = statusNames.map((name) => statusIds.get(name) as string);
  const finalStatusId = route[route.length - 1];

  const documentTypeIds = new Map<string, string>();
  for (const type of seed.documentTypes) {
    const created = unwrap(
      services.documentTypes.create({
        name: type.name,
        causesMovement: type.causesMovement,
        requirements: {
          requiresNumber: type.requiresNumber,
          requiresDocumentDate: type.requiresDocumentDate,
          requiresRegister: type.requiresRegister,
          requiresRegisterEntryNumber: type.requiresRegisterEntryNumber,
        },
      }),
      `тип документа «${type.name}»`,
    );
    documentTypeIds.set(type.name, created.id);
    unwrap(
      services.documentTypes.replaceStatusRoute(created.id, route),
      `маршрут статусів типу «${type.name}»`,
    );
    unwrap(
      services.documentTypes.setStatusFinality({
        documentTypeId: created.id,
        statusId: finalStatusId,
        isFinal: true,
      }),
      `завершальний статус типу «${type.name}»`,
    );
  }

  const operationTypeIds = new Map<string, string>();
  for (const type of seed.operationTypes) {
    const created = unwrap(
      services.operationTypes.create({
        name: type.name,
        primitive: type.primitive,
        basisDocumentRequired: type.basisDocumentRequired,
      }),
      `тип операції «${type.name}»`,
    );
    operationTypeIds.set(type.name, created.id);
    if (type.allowedDocumentTypes.length > 0) {
      unwrap(
        services.operationTypes.setAllowedDocumentTypes(
          created.id,
          type.allowedDocumentTypes.map((name) => {
            const id = documentTypeIds.get(name);
            if (id === undefined) {
              throw new Error(`Тип документа «${name}» не заведено`);
            }
            return id;
          }),
        ),
        `допустимі підстави типу «${type.name}»`,
      );
    }
  }

  return { statusIds, documentTypeIds, operationTypeIds };
}
