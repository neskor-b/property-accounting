# Пункт 9b — конструктори типів операцій і типів документів

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** дати користувачеві створювати й редагувати типи операцій і типи документів зі статусними маршрутами прямо в застосунку — дві нові вкладки екрана `/settings` і картка типу документа, — і закрити цим критерії приймання §15.15, §15.16 та два глухі кути §8.7.

**Архітектура:** зріз чисто рендерерний. Бекенд уже має всі 18 каналів конфігурації, всі правила §5.1/§5.2 в бізнес-логіці й жодного нового каналу не потребує. Фіча `settings` лишається тонкою оболонкою маршруту й вкладок (рішення 60): вміст двох нових вкладок постачають фічі-власниці конфігурації — `operation-types` і `document-types`, — так само як `ReferenceSection` постачає фіча `references`. Тип операції редагується в таблиці вкладки, бо кожен його аспект це рівно один канал; тип документа має підколекцію (маршрут статусів), тож дістає власний маршрут картки `/document-types/$documentTypeId`, що належить фічі `document-types`.

**Стек:** Electron + React 19, Ant Design 6, TanStack Query і Router, React Hook Form + Zod, TypeScript. Жодної нової залежності цей план не додає.

**Спека:** `docs/spec.md` — §5.1 (конструктор типів операцій), §5.2 (конструктор типів документів), §5.5 (статуси й маршрути), §8.5 (екран налаштувань), §8.7 (порожні стани й глухі кути), §15.15 і §15.16 (критерії приймання). Правила зон: `CLAUDE.md`, `docs/rules/renderer.md`. Обґрунтування вже ухваленого — `docs/architecture.md` §5.1, підрозділи «Створення типу документа лишається екрану налаштувань», «Екран налаштувань — сім вкладок §8.5, а не три групи», «Тонка фіча `settings`, панелі — у фіч-власниць», «Реактивації немає: деактивація — дія в один бік».

## Глобальні обмеження

- **Жодного нового каналу IPC, жодної зміни в `domain`, `application`, `infrastructure`, `main`, `preload`.** Якщо задача здається такою, що вимагає нового каналу, — зупинись і винеси розбіжність, а не додавай канал.
- **Renderer не має автоматизованих тестів** (`CLAUDE.md`; `docs/architecture.md` §7). Це свідоме відхилення від типового TDD-циклу skill-а виконання: замість «написати падаючий тест» кожна задача перевіряється `pnpm typecheck && pnpm lint` і названим ручним проходом інтерфейсу. Backend-тести не змінюються, але `pnpm test` входить у гейт кожного коміту, щоб зафіксувати, що бекенд не зачеплено.
- **Гейт перед кожним комітом:** `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті. Допустимі лише два давні попередження lint, названі в `docs/status.md`.
- **Українською кожен рядок інтерфейсу**, колоковано з фічею-власницею. Глобального файлу рядків немає.
- **Імпорт іншої фічі — лише через її `index.ts`.** Глибокі імпорти й цикли заборонені.
- **Ключі запитів приватні у фічі**; інвалідація завжди націлена (`invalidateQueries({ queryKey: … })`), ніколи не гола. `retry: false` на кожному запиті й кожній мутації.
- **Стан не дублюється:** серверні дані не копіюються в `useState`; незбережені значення форми належать React Hook Form; стан екрана, що має пережити навігацію, живе в маршруті.
- **`ui` не читає стан маршруту** (`useSearch`/`useParams`/`getRouteApi` лише в `pages` і `model`), але **може викликати публічний хук іншої фічі**, коли той віддає конфігурацію всього застосунку (`docs/rules/renderer.md` §3a).
- **Жодного селектора на `.ant-*`**, жодного кольору повз токени теми; власна верстка — у колокейтному CSS-модулі.
- **Деактивація незворотна** (рішення 63): каналу `activate` немає в жодної з трьох сутностей; наслідок називається в `Popconfirm` **до** дії.

---

## Карта файлів

**Фіча `operation-types`** (сьогодні лише читальний хук):

- Змінити `src/features/operation-types/api/operation-type-api.ts` — п'ять мутаційних хуків поряд із наявним `useOperationTypes`.
- Створити `src/features/operation-types/lib/primitive-label.ts` — українська назва примітиву руху.
- Створити `src/features/operation-types/ui/OperationTypeSection/{OperationTypeSection.tsx,index.ts}` — панель вкладки.
- Створити `src/features/operation-types/ui/OperationTypeCreateModal/{OperationTypeCreateModal.tsx,index.ts}` — модалка створення.
- Створити `src/features/operation-types/ui/AllowedDocumentTypesModal/{AllowedDocumentTypesModal.tsx,index.ts}` — модалка допустимих підстав.
- Змінити `src/features/operation-types/index.ts` — експорт `OperationTypeSection`.

**Фіча `document-types`** (сьогодні лише два читальні хуки):

- Змінити `src/features/document-types/api/document-type-api.ts` — параметр `includeInactive` в обох читальних хуках і сім мутаційних хуків.
- Створити `src/features/document-types/lib/requirements-summary.ts` — короткий перелік обов'язкових реквізитів для рядка таблиці.
- Створити `src/features/document-types/model/document-type-forms.ts` — Zod-схеми форм назви, реквізитів і створення.
- Створити `src/features/document-types/ui/DocumentTypeSection/{DocumentTypeSection.tsx,index.ts}` — панель вкладки.
- Створити `src/features/document-types/ui/DocumentTypeCreateModal/{DocumentTypeCreateModal.tsx,index.ts}` — двофазне створення.
- Створити `src/features/document-types/ui/DocumentTypeNameForm/{DocumentTypeNameForm.tsx,index.ts}` — секція назви.
- Створити `src/features/document-types/ui/DocumentTypeMovementSwitch/{DocumentTypeMovementSwitch.tsx,index.ts}` — секція «спричиняє рух майна».
- Створити `src/features/document-types/ui/DocumentTypeRequirementsForm/{DocumentTypeRequirementsForm.tsx,index.ts}` — секція реквізитів.
- Створити `src/features/document-types/ui/DocumentTypeStatusRoute/{DocumentTypeStatusRoute.tsx,index.ts}` — секція маршруту статусів і завершальності.
- Створити `src/features/document-types/pages/DocumentTypeCardPage/{DocumentTypeCardPage.tsx,index.ts}` — картка типу.
- Створити `src/features/document-types/routes.tsx` — маршрут `/document-types/$documentTypeId`.
- Змінити `src/features/document-types/index.ts` — експорт `DocumentTypeSection` і `createDocumentTypeRoutes`.

**Фіча `settings`:**

- Змінити `src/features/settings/model/settings-tab.ts` — дві нові вкладки перед п'ятьма, дефолт `operation-types`.
- Змінити `src/features/settings/pages/SettingsPage/SettingsPage.tsx` — збірка вкладок двох родів.

**Композиційний корінь і суміжні екрани:**

- Змінити `src/renderer/app/router.tsx` — підключити `createDocumentTypeRoutes`.
- Змінити `src/features/inventory/ui/InitialBalanceFields/InitialBalanceFields.tsx` — глухий кут §8.7.
- Змінити `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx` — глухий кут §8.7.
- Змінити `src/features/documents/ui/DocumentFilterDrawer/DocumentFilterDrawer.tsx` і `DocumentFilterChips/DocumentFilterChips.tsx` — фільтр бачить неактивні типи.
- Змінити `src/features/references/index.ts` — `ReferenceNameModal` дістає четвертого споживача.

**Документація (остання задача):** `docs/status.md`, `docs/architecture.md`, видалення цього файлу плану.

---

### Задача 1: мутації типів операцій

**Файли:**
- Змінити: `src/features/operation-types/api/operation-type-api.ts`

**Інтерфейси:**
- Споживає: наявні `operationTypeKeys`, `useOperationTypes(includeInactive = false)`.
- Віддає: `useCreateOperationType()`, `useRenameOperationType()`, `useSetBasisDocumentRequired()`, `useSetAllowedDocumentTypes()`, `useDeactivateOperationType()`. Форми аргументів: `mutateAsync(request: OperationTypeCreateRequest)`, `mutateAsync({ operationTypeId, name })`, `mutateAsync({ operationTypeId, required })`, `mutateAsync(request: OperationTypeAllowedDocumentTypesRequest)`, `mutateAsync(operationTypeId)`.

- [ ] **Крок 1: доповнити імпорти**

```ts
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  OperationTypeAllowedDocumentTypesRequest,
  OperationTypeCreateRequest,
} from '../../../shared/schemas';
```

- [ ] **Крок 2: додати п'ять мутаційних хуків**

Дописати в кінець файлу. Інвалідація націлена на `lists()`, а не на один варіант: перелік кешується двічі — активні (форми) і всі (фільтри журналу), і зміна конфігурації стосується обох.

```ts
export function useCreateOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationTypeCreateRequest): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.create(request),
        'Не вдалося створити тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useRenameOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      operationTypeId,
      name,
    }: {
      operationTypeId: string;
      name: string;
    }): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.rename(operationTypeId, name),
        'Не вдалося перейменувати тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetBasisDocumentRequired() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      operationTypeId,
      required,
    }: {
      operationTypeId: string;
      required: boolean;
    }): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.operationTypes.setBasisDocumentRequired(operationTypeId, required),
        'Не вдалося змінити обовʼязковість документа-підстави',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetAllowedDocumentTypes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationTypeAllowedDocumentTypesRequest): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.setAllowedDocumentTypes(request),
        'Не вдалося зберегти перелік допустимих підстав',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useDeactivateOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (operationTypeId: string): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.deactivate(operationTypeId),
        'Не вдалося деактивувати тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
    retry: false,
  });
}
```

- [ ] **Крок 3: гейт**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікується: усе чисте. Хуки поки не мають викликачів — їх додає Задача 2.

- [ ] **Крок 4: коміт**

```bash
git add src/features/operation-types/api/operation-type-api.ts
git commit -m "feat(operation-types): add configuration mutation hooks"
```

---

### Задача 2: панель «Типи операцій»

**Файли:**
- Створити: `src/features/operation-types/lib/primitive-label.ts`
- Створити: `src/features/operation-types/ui/OperationTypeCreateModal/OperationTypeCreateModal.tsx`, `.../index.ts`
- Створити: `src/features/operation-types/ui/AllowedDocumentTypesModal/AllowedDocumentTypesModal.tsx`, `.../index.ts`
- Створити: `src/features/operation-types/ui/OperationTypeSection/OperationTypeSection.tsx`, `.../index.ts`
- Змінити: `src/features/operation-types/index.ts`, `src/features/references/index.ts`

**Інтерфейси:**
- Споживає: хуки Задачі 1; `useOperationTypes(true)`; `useDocumentTypes()` із фічі `document-types`; `ReferenceNameModal` із фічі `references`.
- Віддає: `OperationTypeSection` без пропсів; `movementPrimitiveLabel(primitive: MovementPrimitive): string`.

- [ ] **Крок 1: назва примітиву**

Створити `src/features/operation-types/lib/primitive-label.ts`:

```ts
import type { MovementPrimitive } from '../../../shared/schemas';

// Три примітиви руху — ядро §3, і їх ніколи не стане більше. Мапа належить фічі, що показує
// конфігурацію типів; журнал операцій називає рух реченням, а не цим ярликом.
const labels: Readonly<Record<MovementPrimitive, string>> = {
  INCOMING: 'Надходження',
  TRANSFER: 'Переміщення',
  OUTGOING: 'Вибуття',
};

export function movementPrimitiveLabel(primitive: MovementPrimitive): string {
  return labels[primitive];
}
```

- [ ] **Крок 2: модалка створення типу операції**

Створити `src/features/operation-types/ui/OperationTypeCreateModal/OperationTypeCreateModal.tsx`. Форма бере рівно ті три поля, що приймає канал `create`; примітив після створення не змінюється ніколи (§5.1), тож попередження стоїть поруч із полем.

```tsx
import { Alert, Form, Input, Modal, Select, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { movementPrimitiveLabel } from '../../lib/primitive-label';

const schema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
  primitive: z.enum(['INCOMING', 'TRANSFER', 'OUTGOING']),
  basisDocumentRequired: z.boolean(),
});

export type OperationTypeCreateValues = z.infer<typeof schema>;

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: OperationTypeCreateValues) => void;
  readonly onCancel: () => void;
};

const primitives: readonly MovementPrimitive[] = ['INCOMING', 'TRANSFER', 'OUTGOING'];

export function OperationTypeCreateModal({
  open,
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const { control, handleSubmit, formState } = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', primitive: 'INCOMING', basisDocumentRequired: false },
  });

  return (
    <Modal
      open={open}
      title="Створити тип операції"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => void handleSubmit(onSubmit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form layout="vertical">
        <Form.Item
          label="Назва"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
        </Form.Item>
        <Form.Item label="Примітив руху">
          <Controller
            name="primitive"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={primitives.map((primitive) => ({
                  value: primitive,
                  label: movementPrimitiveLabel(primitive),
                }))}
              />
            )}
          />
          <Typography.Text type="secondary">
            Примітив не змінюється після створення: історичні залишки мають відтворюватися
            однаково завжди. Потрібен інший механізм — створіть новий тип.
          </Typography.Text>
        </Form.Item>
        <Form.Item label="Документ-підстава обовʼязковий">
          <Controller
            name="basisDocumentRequired"
            control={control}
            render={({ field }) => <Switch checked={field.value} onChange={field.onChange} />}
          />
        </Form.Item>
      </Form>
      {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}
    </Modal>
  );
}
```

`index.ts`:

```ts
export { OperationTypeCreateModal } from './OperationTypeCreateModal';
```

- [ ] **Крок 3: модалка допустимих підстав**

Створити `src/features/operation-types/ui/AllowedDocumentTypesModal/AllowedDocumentTypesModal.tsx`. Перелік §5.1 — лише активні типи, що спричиняють рух; порожній перелік пояснює себе.

```tsx
import { Alert, Checkbox, Modal, Typography } from 'antd';
import { useState } from 'react';
import { useDocumentTypes } from '../../../document-types';

type AllowedDocumentTypesModalProps = {
  readonly open: boolean;
  readonly operationTypeName: string;
  readonly selectedIds: readonly string[];
  readonly confirmLoading: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (documentTypeIds: readonly string[]) => void;
  readonly onCancel: () => void;
};

export function AllowedDocumentTypesModal({
  open,
  operationTypeName,
  selectedIds,
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: AllowedDocumentTypesModalProps) {
  // Незбережений вибір — ефемерний стан модалки; викликач монтує її наново на кожне відкриття
  // (`key`), тож початкове значення не треба синхронізувати ефектом.
  const [checked, setChecked] = useState<readonly string[]>(selectedIds);
  const documentTypes = useDocumentTypes();
  const movementTypes = (documentTypes.data ?? []).filter((type) => type.causesMovement);

  return (
    <Modal
      open={open}
      title={`Допустимі підстави — ${operationTypeName}`}
      okText="Зберегти"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => onSubmit(checked)}
      onCancel={onCancel}
      destroyOnHidden
    >
      {movementTypes.length === 0 ? (
        <Typography.Text type="secondary">
          Активних типів документів, що спричиняють рух майна, ще немає. Створіть такий тип на
          вкладці «Типи документів».
        </Typography.Text>
      ) : (
        <Checkbox.Group
          value={[...checked]}
          onChange={(next) => setChecked(next as string[])}
          options={movementTypes.map((type) => ({ value: type.id, label: type.name }))}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        />
      )}
      {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}
    </Modal>
  );
}
```

`index.ts`: `export { AllowedDocumentTypesModal } from './AllowedDocumentTypesModal';`

- [ ] **Крок 4: панель вкладки**

Створити `src/features/operation-types/ui/OperationTypeSection/OperationTypeSection.tsx`. Структура повторює `ReferenceSection`: стани завантаження, `Popconfirm` із незворотністю, помилка мутації читається з самої мутації й не дзеркалиться в стан.

```tsx
import { Alert, Button, Empty, Flex, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/contracts';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentTypes } from '../../../document-types';
import { ReferenceNameModal } from '../../../references';
import {
  useCreateOperationType,
  useDeactivateOperationType,
  useOperationTypes,
  useRenameOperationType,
  useSetAllowedDocumentTypes,
  useSetBasisDocumentRequired,
} from '../../api/operation-type-api';
import { movementPrimitiveLabel } from '../../lib/primitive-label';
import { AllowedDocumentTypesModal } from '../AllowedDocumentTypesModal';
import { OperationTypeCreateModal } from '../OperationTypeCreateModal';

export function OperationTypeSection() {
  const catalog = useOperationTypes(true);
  const documentTypes = useDocumentTypes();
  const creation = useCreateOperationType();
  const rename = useRenameOperationType();
  const basisRequired = useSetBasisDocumentRequired();
  const allowedTypes = useSetAllowedDocumentTypes();
  const deactivation = useDeactivateOperationType();

  const [isCreating, setIsCreating] = useState(false);
  const [renaming, setRenaming] = useState<OperationTypeDto | null>(null);
  const [editingAllowed, setEditingAllowed] = useState<OperationTypeDto | null>(null);
  // Модалки перемонтовуються на кожне відкриття, щоб набране в попередній цілі не протікало
  // в наступну — той самий засіб, що ReferenceSection застосовує до ReferenceNameModal.
  const [modalSession, setModalSession] = useState(0);

  function openCreate(): void {
    creation.reset();
    setModalSession((session) => session + 1);
    setIsCreating(true);
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типів операцій…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={publicErrorOf(catalog.error, 'Не вдалося завантажити типи операцій')?.message}
      />
    );
  }

  const documentTypeName = (id: string): string =>
    documentTypes.data?.find((type) => type.id === id)?.name ?? 'Невідомий тип';

  const columns: ColumnsType<OperationTypeDto> = [
    { title: 'Назва', dataIndex: 'name' },
    { title: 'Примітив руху', render: (_, record) => movementPrimitiveLabel(record.primitive) },
    {
      title: 'Підстава обовʼязкова',
      render: (_, record) => (
        <Switch
          checked={record.basisDocumentRequired}
          disabled={!record.isActive}
          loading={basisRequired.isPending && basisRequired.variables?.operationTypeId === record.id}
          onChange={(required) =>
            void basisRequired
              .mutateAsync({ operationTypeId: record.id, required })
              .catch(() => undefined)
          }
        />
      ),
    },
    {
      title: 'Допустимі підстави',
      render: (_, record) => (
        <Space direction="vertical" size={4}>
          <Typography.Text
            type={record.allowedDocumentTypeIds.length === 0 ? 'secondary' : undefined}
          >
            {record.allowedDocumentTypeIds.length === 0
              ? 'Не налаштовано'
              : record.allowedDocumentTypeIds.map(documentTypeName).join(', ')}
          </Typography.Text>
          {record.isActive ? (
            <Button
              type="link"
              onClick={() => {
                allowedTypes.reset();
                setModalSession((session) => session + 1);
                setEditingAllowed(record);
              }}
            >
              Змінити
            </Button>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Стан',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний тип">Неактивний</Tag>,
    },
    {
      title: 'Дії',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            onClick={() => {
              rename.reset();
              setModalSession((session) => session + 1);
              setRenaming(record);
            }}
          >
            Перейменувати
          </Button>
          {record.isActive ? (
            <Popconfirm
              title={`Деактивувати «${record.name}»?`}
              description={
                'Деактивований тип не пропонується в майстрі операції. Повернути його активним ' +
                'не можна — доведеться створити тип наново.'
              }
              okText="Деактивувати"
              cancelText="Скасувати"
              onConfirm={() => void deactivation.mutateAsync(record.id).catch(() => undefined)}
            >
              <Button
                type="link"
                danger
                loading={deactivation.isPending && deactivation.variables === record.id}
              >
                Деактивувати
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  // Поки мутація в польоті, відмова попередньої спроби не показується як свіжа.
  const rowFailure =
    [
      !basisRequired.isPending
        ? publicErrorOf(basisRequired.error, 'Не вдалося змінити обовʼязковість підстави')?.message
        : null,
      !deactivation.isPending
        ? publicErrorOf(deactivation.error, 'Не вдалося деактивувати тип операції')?.message
        : null,
    ].find((message) => message) ?? null;

  return (
    <section aria-labelledby="operation-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Typography.Title id="operation-types-title" level={4} style={{ margin: 0 }}>
          Типи операцій
        </Typography.Title>
        <Button type="primary" onClick={openCreate}>
          Створити тип операції
        </Button>
      </Flex>
      {rowFailure ? (
        <Alert type="error" showIcon title={rowFailure} style={{ marginBottom: 16 }} />
      ) : null}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={catalog.data ?? []}
        pagination={false}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів операцій ще немає">
              <Button onClick={openCreate}>Створити тип операції</Button>
            </Empty>
          ),
        }}
      />
      <OperationTypeCreateModal
        key={`create-${modalSession}`}
        open={isCreating}
        confirmLoading={creation.isPending}
        errorMessage={
          publicErrorOf(creation.error, 'Не вдалося створити тип операції')?.message ?? null
        }
        onSubmit={(values) =>
          void creation
            .mutateAsync(values)
            .then(() => setIsCreating(false))
            .catch(() => undefined)
        }
        onCancel={() => setIsCreating(false)}
      />
      <ReferenceNameModal
        key={`rename-${modalSession}`}
        open={renaming !== null}
        title="Перейменувати тип операції"
        okText="Перейменувати"
        initialValue={renaming?.name ?? ''}
        confirmLoading={rename.isPending}
        errorMessage={
          publicErrorOf(rename.error, 'Не вдалося перейменувати тип операції')?.message ?? null
        }
        onSubmit={(name) => {
          if (!renaming) return;
          void rename
            .mutateAsync({ operationTypeId: renaming.id, name })
            .then(() => setRenaming(null))
            .catch(() => undefined);
        }}
        onCancel={() => setRenaming(null)}
      />
      {editingAllowed ? (
        <AllowedDocumentTypesModal
          key={`allowed-${modalSession}`}
          open
          operationTypeName={editingAllowed.name}
          selectedIds={editingAllowed.allowedDocumentTypeIds}
          confirmLoading={allowedTypes.isPending}
          errorMessage={
            publicErrorOf(allowedTypes.error, 'Не вдалося зберегти перелік допустимих підстав')
              ?.message ?? null
          }
          onSubmit={(documentTypeIds) =>
            void allowedTypes
              .mutateAsync({
                operationTypeId: editingAllowed.id,
                documentTypeIds: [...documentTypeIds],
              })
              .then(() => setEditingAllowed(null))
              .catch(() => undefined)
          }
          onCancel={() => setEditingAllowed(null)}
        />
      ) : null}
    </section>
  );
}
```

`index.ts`: `export { OperationTypeSection } from './OperationTypeSection';`

- [ ] **Крок 5: розширити два публічні API**

Дописати в `src/features/references/index.ts`:

```ts
// Модалка з одним полем «Назва» не знає ні виду довідника, ні мутації (рішення 65) — тому нею
// перейменовується й тип операції з панелі фічі `operation-types`. Четвертий реальний споживач.
export { ReferenceNameModal } from './ui/ReferenceNameModal';
```

Дописати в `src/features/operation-types/index.ts`:

```ts
// Панель вкладки екрана налаштувань: фіча, що володіє конфігурацією, володіє і єдиним екраном,
// який її редагує (docs/rules/renderer.md §3a, прецедент ReferenceSection).
export { OperationTypeSection } from './ui/OperationTypeSection';
```

- [ ] **Крок 6: гейт**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікується: чисто.

- [ ] **Крок 7: коміт**

```bash
git add src/features/operation-types src/features/references/index.ts
git commit -m "feat(operation-types): add settings panel with create, rename, basis and deactivate"
```

---

### Задача 3: вкладка «Типи операцій» на екрані налаштувань

**Файли:**
- Змінити: `src/features/settings/model/settings-tab.ts`
- Змінити: `src/features/settings/pages/SettingsPage/SettingsPage.tsx`

**Інтерфейси:**
- Споживає: `OperationTypeSection` із `../../operation-types`.
- Віддає: `settingsTabSchema`, що знає вкладку `operation-types` і має її типовою.

- [ ] **Крок 1: схема вкладок**

У `settings-tab.ts` замінити перелік і коментар над ним:

```ts
// Сім розділів §8.5 у порядку спеки: два конструктори типів, потім пʼять довідників. Типова
// вкладка — `operation-types`, перший розділ переліку §8.5. Вкладку `document-types` додає
// Задача 7 разом із її панеллю: значення схеми без панелі було б мертвим кодом.
export const settingsTabSchema = z.enum([
  'operation-types',
  'locations',
  'persons',
  'statuses',
  'books',
  'registers',
]);
```

Замінити `.catch('locations')` на `.catch('operation-types')` у `settingsSearchParamsSchema` і в `toSettingsTab`, а `.default('locations')` — на `.default('operation-types')`.

- [ ] **Крок 2: збірка вкладок двох родів**

У `SettingsPage.tsx` додати імпорт `import { OperationTypeSection } from '../../../operation-types';` і замінити побудову `items`:

```tsx
        items={[
          {
            key: 'operation-types',
            label: 'Типи операцій',
            children: <OperationTypeSection />,
          },
          ...settingsReferenceSections.map((section) => ({
            key: section.tab,
            label: referenceCopy[section.kind].tabLabel,
            children: <ReferenceSection kind={section.kind} />,
          })),
        ]}
```

Коментар у `settings-sections.ts` («Задача 9b допише два розділи…») привести у відповідність: перелік тепер описує лише пʼять довідникових вкладок, а конструктори збираються в `SettingsPage`.

- [ ] **Крок 3: гейт і ручна перевірка**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`, далі `pnpm start`.
Перевірити вручну: «Налаштування обліку» відкривається на вкладці «Типи операцій»; видно шість початкових типів; створення нового типу з примітивом ПЕРЕМІЩЕННЯ додає рядок; перейменування змінює назву й у фільтрі журналу операцій; перемикач «підстава обовʼязкова» лишається після переходу на іншу вкладку й назад; «Змінити» допустимі підстави зберігає вибір; деактивований тип зникає з майстра операції, але лишається у фільтрі журналу; адреса `#/settings?tab=locations` і далі відкриває довідник місць.

- [ ] **Крок 4: коміт**

```bash
git add src/features/settings
git commit -m "feat(settings): add operation types tab and move the default tab to it"
```

---

### Задача 4: читання й мутації типів документів

**Файли:**
- Змінити: `src/features/document-types/api/document-type-api.ts`
- Змінити: `src/features/documents/ui/DocumentFilterDrawer/DocumentFilterDrawer.tsx`
- Змінити: `src/features/documents/ui/DocumentFilterChips/DocumentFilterChips.tsx`

**Інтерфейси:**
- Віддає: `useDocumentTypes(includeInactive = false)`, `useDocumentTypeStatuses(documentTypeId: string | null, includeInactive = false)`, `useCreateDocumentType()`, `useRenameDocumentType()`, `useSetDocumentTypeCausesMovement()`, `useSetDocumentTypeRequiredFields()`, `useSetDocumentTypeStatusRoute()`, `useSetDocumentTypeStatusFinality()`, `useDeactivateDocumentType()`.
- Аргументи мутацій дослівно повторюють контракти каналів: `DocumentTypeCreateRequest`, `{ documentTypeId, name }`, `{ documentTypeId, causesMovement }`, `{ documentTypeId, requirements }`, `{ documentTypeId, statusIds }`, `{ documentTypeId, statusId, isFinal }`, `{ documentTypeId }`.

- [ ] **Крок 1: ключі й параметр `includeInactive`**

Замінити фабрику ключів і обидва читальні хуки:

```ts
const documentTypeKeys = {
  all: ['document-types'] as const,
  lists: () => [...documentTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...documentTypeKeys.lists(), { includeInactive }] as const,
  statusRoutes: () => [...documentTypeKeys.all, 'statuses'] as const,
  statusRoute: (documentTypeId: string, includeInactive: boolean) =>
    [...documentTypeKeys.statusRoutes(), documentTypeId, { includeInactive }] as const,
};

// `includeInactive` типово `false`: форми пропонують лише активні типи. Перелік із неактивними
// потрібен фільтру списку документів (документи знятого типу мають лишатися знайденими) і
// таблиці налаштувань — обидва вмикають його явно, дзеркально `useOperationTypes`.
export function useDocumentTypes(includeInactive = false) {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.list(includeInactive),
    queryFn: (): Promise<readonly DocumentTypeDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.list(includeInactive),
        'Не вдалося завантажити типи документів',
      ),
    retry: false,
  }));
}

// Картка типу показує й ті кроки маршруту, чий статус деактивовано в довіднику: маршрут
// лишається чинним, поки його не перезаписано, і сховати з нього крок означало б показати
// користувачеві не той маршрут, який діє.
export function useDocumentTypeStatuses(documentTypeId: string | null, includeInactive = false) {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.statusRoute(documentTypeId ?? '', includeInactive),
    queryFn: (): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.documentTypes.listStatuses({
            documentTypeId: documentTypeId ?? '',
            includeInactive,
          }),
        'Не вдалося завантажити статуси типу документа',
      ),
    enabled: documentTypeId !== null,
    retry: false,
  }));
}
```

- [ ] **Крок 2: сім мутаційних хуків**

Дописати в той самий файл. Імпорти доповнити: `useMutation`, `useQueryClient` із `@tanstack/react-query`; типи запитів — із `../../../shared/schemas`.

```ts
export function useCreateDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeCreateRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.create(request),
        'Не вдалося створити тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useRenameDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeRenameRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.rename(request),
        'Не вдалося перейменувати тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeCausesMovement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeCausesMovementRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setCausesMovement(request),
        'Не вдалося змінити ознаку руху',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeRequiredFields() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeRequiredFieldsRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setRequiredFields(request),
        'Не вдалося зберегти обовʼязкові реквізити',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeStatusRoute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      request: DocumentTypeStatusRouteRequest,
    ): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setStatusRoute(request),
        'Не вдалося зберегти маршрут статусів',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.statusRoutes() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeStatusFinality() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeStatusFinalityRequest): Promise<DocumentTypeStatusDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setStatusFinality(request),
        'Не вдалося змінити завершальність статусу',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.statusRoutes() });
    },
    retry: false,
  });
}

export function useDeactivateDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeDeactivateRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.deactivate(request),
        'Не вдалося деактивувати тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}
```

- [ ] **Крок 3: фільтр списку документів бачить неактивні типи**

Це суміжна правка, яку робить необхідною сам зріз: доти деактивувати тип документа інтерфейсом було неможливо, тож фільтр із самими активними типами не міг втратити жодного документа. Щойно деактивація стає доступною, документи знятого типу зникли б із фільтра.

У `DocumentFilterDrawer.tsx` і `DocumentFilterChips.tsx` замінити `useDocumentTypes()` на `useDocumentTypes(true)`. Форми (`DocumentForm`, `DocumentCreateForm`) лишаються на активних типах — новий документ знятого типу не створюється.

- [ ] **Крок 4: гейт**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікується: чисто.

- [ ] **Крок 5: коміт**

```bash
git add src/features/document-types/api src/features/documents/ui/DocumentFilterDrawer src/features/documents/ui/DocumentFilterChips
git commit -m "feat(document-types): add configuration mutations and inactive-aware reads"
```

---

### Задача 5: маршрут і картка типу документа — скалярні секції

**Файли:**
- Створити: `src/features/document-types/model/document-type-forms.ts`
- Створити: `src/features/document-types/ui/DocumentTypeNameForm/{DocumentTypeNameForm.tsx,index.ts}`
- Створити: `src/features/document-types/ui/DocumentTypeMovementSwitch/{DocumentTypeMovementSwitch.tsx,index.ts}`
- Створити: `src/features/document-types/ui/DocumentTypeRequirementsForm/{DocumentTypeRequirementsForm.tsx,index.ts}`
- Створити: `src/features/document-types/pages/DocumentTypeCardPage/{DocumentTypeCardPage.tsx,index.ts}`
- Створити: `src/features/document-types/routes.tsx`
- Змінити: `src/features/document-types/index.ts`, `src/renderer/app/router.tsx`

**Інтерфейси:**
- Споживає: хуки Задачі 4.
- Віддає: маршрут `/document-types/$documentTypeId`; `createDocumentTypeRoutes(parentRoute)`; три компоненти секцій, кожен приймає `documentType: DocumentTypeDto`.

- [ ] **Крок 1: схеми форм**

Створити `src/features/document-types/model/document-type-forms.ts`:

```ts
import { z } from 'zod';

export const documentTypeNameSchema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
});

export type DocumentTypeNameValues = z.infer<typeof documentTypeNameSchema>;

export const documentTypeRequirementsSchema = z.object({
  requiresNumber: z.boolean(),
  requiresDocumentDate: z.boolean(),
  requiresRegister: z.boolean(),
  requiresRegisterEntryNumber: z.boolean(),
});

export type DocumentTypeRequirementsValues = z.infer<typeof documentTypeRequirementsSchema>;

export const documentTypeCreateSchema = documentTypeNameSchema.extend({
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
});

export type DocumentTypeCreateValues = z.infer<typeof documentTypeCreateSchema>;
```

- [ ] **Крок 2: секція назви**

Створити `DocumentTypeNameForm.tsx`. Значення форми приходять із запиту через `values`, а не копіюються ефектом.

```tsx
import { Alert, Button, Card, Form, Input } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useRenameDocumentType } from '../../api/document-type-api';
import {
  documentTypeNameSchema,
  type DocumentTypeNameValues,
} from '../../model/document-type-forms';

type DocumentTypeNameFormProps = {
  readonly documentType: DocumentTypeDto;
};

export function DocumentTypeNameForm({ documentType }: DocumentTypeNameFormProps) {
  const rename = useRenameDocumentType();
  const { control, handleSubmit, formState } = useForm<DocumentTypeNameValues>({
    resolver: zodResolver(documentTypeNameSchema),
    values: { name: documentType.name },
  });
  const failure = publicErrorOf(rename.error, 'Не вдалося перейменувати тип документа');

  return (
    <Card title="Назва">
      <Form
        layout="vertical"
        onFinish={() =>
          void handleSubmit((values) =>
            rename
              .mutateAsync({ documentTypeId: documentType.id, name: values.name })
              .catch(() => undefined),
          )()
        }
      >
        <Form.Item
          label="Назва типу"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={rename.isPending}>
          Зберегти назву
        </Button>
        {failure ? (
          <Alert type="error" showIcon title={failure.message} style={{ marginTop: 16 }} />
        ) : null}
      </Form>
      <Alert
        type="info"
        showIcon
        style={{ marginTop: 16 }}
        title="Назва зберігається посиланням: зміна видно й на вже створених документах цього типу."
      />
    </Card>
  );
}
```

`index.ts`: `export { DocumentTypeNameForm } from './DocumentTypeNameForm';`

- [ ] **Крок 3: секція «спричиняє рух майна»**

Створити `DocumentTypeMovementSwitch.tsx`. Стан перемикача читається з запиту, тож після відмови `DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED` він сам повертається до збереженого значення.

```tsx
import { Alert, Card, Space, Switch, Typography } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useSetDocumentTypeCausesMovement } from '../../api/document-type-api';

type DocumentTypeMovementSwitchProps = {
  readonly documentType: DocumentTypeDto;
};

export function DocumentTypeMovementSwitch({ documentType }: DocumentTypeMovementSwitchProps) {
  const movement = useSetDocumentTypeCausesMovement();
  const failure = !movement.isPending
    ? publicErrorOf(movement.error, 'Не вдалося змінити ознаку руху')
    : null;

  return (
    <Card title="Рух майна">
      <Space direction="vertical" size="small">
        <Space>
          <Switch
            checked={documentType.causesMovement}
            loading={movement.isPending}
            onChange={(causesMovement) =>
              void movement
                .mutateAsync({ documentTypeId: documentType.id, causesMovement })
                .catch(() => undefined)
            }
          />
          <Typography.Text>Документ цього типу спричиняє рух майна</Typography.Text>
        </Space>
        <Typography.Text type="secondary">
          Лише тип, що спричиняє рух, можна вибрати підставою операції. Зняти ознаку в типу, який
          уже був підставою проведеної операції, не можна.
        </Typography.Text>
        {failure ? <Alert type="error" showIcon title={failure.message} /> : null}
      </Space>
    </Card>
  );
}
```

`index.ts`: `export { DocumentTypeMovementSwitch } from './DocumentTypeMovementSwitch';`

- [ ] **Крок 4: секція обовʼязкових реквізитів**

Створити `DocumentTypeRequirementsForm.tsx`. Канал бере всі чотири реквізити разом, тож секція має одну кнопку збереження.

```tsx
import { Alert, Button, Card, Checkbox, Flex, Form } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useSetDocumentTypeRequiredFields } from '../../api/document-type-api';
import {
  documentTypeRequirementsSchema,
  type DocumentTypeRequirementsValues,
} from '../../model/document-type-forms';

type DocumentTypeRequirementsFormProps = {
  readonly documentType: DocumentTypeDto;
};

const fields: readonly { name: keyof DocumentTypeRequirementsValues; label: string }[] = [
  { name: 'requiresNumber', label: 'Номер документа' },
  { name: 'requiresDocumentDate', label: 'Дата документа' },
  { name: 'requiresRegister', label: 'Журнал реєстрації' },
  { name: 'requiresRegisterEntryNumber', label: 'Номер запису в журналі' },
];

export function DocumentTypeRequirementsForm({ documentType }: DocumentTypeRequirementsFormProps) {
  const requiredFields = useSetDocumentTypeRequiredFields();
  const { control, handleSubmit } = useForm<DocumentTypeRequirementsValues>({
    resolver: zodResolver(documentTypeRequirementsSchema),
    values: {
      requiresNumber: documentType.requiresNumber,
      requiresDocumentDate: documentType.requiresDocumentDate,
      requiresRegister: documentType.requiresRegister,
      requiresRegisterEntryNumber: documentType.requiresRegisterEntryNumber,
    },
  });
  const failure = publicErrorOf(requiredFields.error, 'Не вдалося зберегти обовʼязкові реквізити');

  return (
    <Card title="Обовʼязкові реквізити">
      <Form
        layout="vertical"
        onFinish={() =>
          void handleSubmit((values) =>
            requiredFields
              .mutateAsync({ documentTypeId: documentType.id, requirements: values })
              .catch(() => undefined),
          )()
        }
      >
        <Flex vertical gap="small" style={{ marginBottom: 16 }}>
          {fields.map((field) => (
            <Controller
              key={field.name}
              name={field.name}
              control={control}
              render={({ field: controlled }) => (
                <Checkbox
                  checked={controlled.value}
                  onChange={(event) => controlled.onChange(event.target.checked)}
                >
                  {field.label}
                </Checkbox>
              )}
            />
          ))}
        </Flex>
        <Button type="primary" htmlType="submit" loading={requiredFields.isPending}>
          Зберегти реквізити
        </Button>
        {failure ? (
          <Alert type="error" showIcon title={failure.message} style={{ marginTop: 16 }} />
        ) : null}
      </Form>
    </Card>
  );
}
```

`index.ts`: `export { DocumentTypeRequirementsForm } from './DocumentTypeRequirementsForm';`

- [ ] **Крок 5: сторінка картки**

Створити `DocumentTypeCardPage.tsx`. Окремого каналу читання одного типу немає й новий не заводимо: тип береться з уже кешованого переліку з неактивними.

```tsx
import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import {
  AlertState,
  EmptyState,
  LoadingState,
  PageTitle,
} from '../../../../renderer/lib/components';
import { useDocumentTypes } from '../../api/document-type-api';
import { DocumentTypeMovementSwitch } from '../../ui/DocumentTypeMovementSwitch';
import { DocumentTypeNameForm } from '../../ui/DocumentTypeNameForm';
import { DocumentTypeRequirementsForm } from '../../ui/DocumentTypeRequirementsForm';

const documentTypeCardRoute = getRouteApi('/document-types/$documentTypeId');

export function DocumentTypeCardPage() {
  const { documentTypeId } = documentTypeCardRoute.useParams();
  // Той самий кешований перелік, що читає таблиця налаштувань: конфігурація — десятки рядків,
  // і окремий канал читання одного типу дав би другий шлях до тих самих даних.
  const catalog = useDocumentTypes(true);

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типу документа…" />;
  }
  if (catalog.isError) {
    return <AlertState description="Не вдалося завантажити тип документа" />;
  }

  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;
  if (!documentType) {
    return <EmptyState description="Тип документа не знайдено" />;
  }

  return (
    <section aria-labelledby="document-type-card-title">
      <PageTitle id="document-type-card-title" fallbackTo="/settings">
        {documentType.name}
      </PageTitle>
      <Flex vertical gap="large">
        <DocumentTypeNameForm documentType={documentType} />
        <DocumentTypeMovementSwitch documentType={documentType} />
        <DocumentTypeRequirementsForm documentType={documentType} />
      </Flex>
    </section>
  );
}
```

`index.ts`: `export { DocumentTypeCardPage } from './DocumentTypeCardPage';`

Секція маршруту статусів додається Задачею 6 — вона четверта в цьому `Flex`.

- [ ] **Крок 6: маршрут фічі**

Створити `src/features/document-types/routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DocumentTypeCardPage } from './pages/DocumentTypeCardPage';

// Навігаційного пункту фіча не має: картка типу досяжна лише з вкладки «Типи документів»
// екрана налаштувань, який уже стоїть у меню.
export function createDocumentTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/document-types/$documentTypeId',
    component: DocumentTypeCardPage,
  });

  return [cardRoute] as const;
}
```

Дописати в `src/features/document-types/index.ts`:

```ts
export { createDocumentTypeRoutes } from './routes';
```

У `src/renderer/app/router.tsx` додати імпорт `createDocumentTypeRoutes` із `'../../features/document-types'` і рядок `...createDocumentTypeRoutes(rootRoute),` у `routeTree`.

- [ ] **Крок 7: гейт і ручна перевірка**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`, далі `pnpm start`.
Перевірити вручну: адреса `#/document-types/<id наявного типу>` відкриває картку; збережена назва одразу видно в списку документів; спроба зняти «спричиняє рух» у типу, який уже був підставою проведеної операції, показує відмову поруч, а перемикач повертається ввімкненим; збереження реквізитів змінює обовʼязковість полів у формі створення документа цього типу; «Назад» веде на екран налаштувань.

- [ ] **Крок 8: коміт**

```bash
git add src/features/document-types src/renderer/app/router.tsx
git commit -m "feat(document-types): add type card route with name, movement and requirements"
```

---

### Задача 6: секція маршруту статусів і завершальності

**Файли:**
- Створити: `src/features/document-types/ui/DocumentTypeStatusRoute/{DocumentTypeStatusRoute.tsx,index.ts}`
- Змінити: `src/features/document-types/pages/DocumentTypeCardPage/DocumentTypeCardPage.tsx`

**Інтерфейси:**
- Споживає: `useDocumentTypeStatuses(documentTypeId, true)`, `useSetDocumentTypeStatusRoute()`, `useSetDocumentTypeStatusFinality()`, `useReferenceOptions('STATUS')` із фічі `references`.
- Віддає: `DocumentTypeStatusRoute` із пропсом `documentTypeId: string`.

- [ ] **Крок 1: компонент маршруту**

Створити `DocumentTypeStatusRoute.tsx`. Незбережений маршрут — стан форми, тож ним володіє React Hook Form (`useFieldArray` дає `move`, `append`, `remove`), а збережений приходить із запиту через `values`. Завершальність — окремий канал, що знає лише збережені пари, тож її перемикач вимкнений для щойно доданого кроку до збереження маршруту.

```tsx
import { Alert, Button, Card, Empty, Flex, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useReferenceOptions } from '../../../references';
import {
  useDocumentTypeStatuses,
  useSetDocumentTypeStatusFinality,
  useSetDocumentTypeStatusRoute,
} from '../../api/document-type-api';

type DocumentTypeStatusRouteProps = {
  readonly documentTypeId: string;
};

type RouteStepValues = {
  statusId: string;
  statusName: string;
};

type RouteFormValues = {
  steps: RouteStepValues[];
};

export function DocumentTypeStatusRoute({ documentTypeId }: DocumentTypeStatusRouteProps) {
  const savedRoute = useDocumentTypeStatuses(documentTypeId, true);
  const statuses = useReferenceOptions('STATUS');
  const saveRoute = useSetDocumentTypeStatusRoute();
  const finality = useSetDocumentTypeStatusFinality();
  const [statusToAdd, setStatusToAdd] = useState<string | null>(null);

  const saved = savedRoute.data ?? [];
  const { control, handleSubmit } = useForm<RouteFormValues>({
    values: {
      steps: saved.map((step) => ({ statusId: step.statusId, statusName: step.statusName })),
    },
  });
  const { fields, append, remove, move } = useFieldArray({ control, name: 'steps' });

  if (savedRoute.isLoading) {
    return <LoadingState description="Завантаження маршруту статусів…" />;
  }
  if (savedRoute.isError) {
    return <AlertState description="Не вдалося завантажити маршрут статусів" />;
  }

  const savedStatusIds = new Set(saved.map((step) => step.statusId));
  const finalStatusIds = new Set(saved.filter((step) => step.isFinal).map((step) => step.statusId));
  const inactiveStatusIds = new Set(
    saved.filter((step) => !step.statusIsActive).map((step) => step.statusId),
  );
  const usedIds = new Set(fields.map((step) => step.statusId));
  const addable = (statuses.data ?? []).filter(
    (status) => status.isActive && !usedIds.has(status.id),
  );

  const columns: ColumnsType<(typeof fields)[number]> = [
    { title: 'Крок', render: (_, __, index) => index + 1 },
    {
      title: 'Статус',
      render: (_, record) => (
        <Space>
          {record.statusName}
          {inactiveStatusIds.has(record.statusId) ? (
            <Tag aria-label="Статус деактивовано в довіднику">Неактивний</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Завершальний',
      render: (_, record) => (
        <Switch
          checked={finalStatusIds.has(record.statusId)}
          disabled={!savedStatusIds.has(record.statusId)}
          loading={finality.isPending && finality.variables?.statusId === record.statusId}
          onChange={(isFinal) =>
            void finality
              .mutateAsync({ documentTypeId, statusId: record.statusId, isFinal })
              .catch(() => undefined)
          }
        />
      ),
    },
    {
      title: 'Порядок',
      render: (_, __, index) => (
        <Space>
          <Button type="link" disabled={index === 0} onClick={() => move(index, index - 1)}>
            Вгору
          </Button>
          <Button
            type="link"
            disabled={index === fields.length - 1}
            onClick={() => move(index, index + 1)}
          >
            Вниз
          </Button>
          <Button type="link" danger onClick={() => remove(index)}>
            Прибрати
          </Button>
        </Space>
      ),
    },
  ];

  const routeFailure = publicErrorOf(saveRoute.error, 'Не вдалося зберегти маршрут статусів');
  const finalityFailure = !finality.isPending
    ? publicErrorOf(finality.error, 'Не вдалося змінити завершальність статусу')
    : null;

  return (
    <Card title="Маршрут статусів">
      <Table
        rowKey="id"
        columns={columns}
        dataSource={fields}
        pagination={false}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Маршрут статусів не налаштовано. Тип документа без жодного статусу зберегти не можна."
            />
          ),
        }}
      />
      <Flex gap="small" align="center" style={{ marginTop: 16 }}>
        <Select
          style={{ minWidth: 240 }}
          placeholder="Додати статус"
          value={statusToAdd}
          onChange={(value: string) => setStatusToAdd(value)}
          options={addable.map((status) => ({ value: status.id, label: status.name }))}
          notFoundContent="Активних статусів поза маршрутом немає"
        />
        <Button
          disabled={statusToAdd === null}
          onClick={() => {
            const status = (statuses.data ?? []).find((entry) => entry.id === statusToAdd);
            if (!status) return;
            append({ statusId: status.id, statusName: status.name });
            setStatusToAdd(null);
          }}
        >
          Додати крок
        </Button>
      </Flex>
      {statuses.isSuccess && (statuses.data ?? []).length === 0 ? (
        <Typography.Text type="secondary">
          Статусів у довіднику ще немає — створіть їх на вкладці «Статуси» екрана налаштувань.
        </Typography.Text>
      ) : null}
      <Flex justify="space-between" align="center" style={{ marginTop: 16 }}>
        <Button
          type="primary"
          loading={saveRoute.isPending}
          disabled={fields.length === 0}
          onClick={() =>
            void handleSubmit((values) =>
              saveRoute
                .mutateAsync({
                  documentTypeId,
                  statusIds: values.steps.map((step) => step.statusId),
                })
                .catch(() => undefined),
            )()
          }
        >
          Зберегти маршрут
        </Button>
        <Typography.Text type="secondary">
          Завершальність зберігається окремо й одразу — лише для кроків уже збереженого маршруту.
        </Typography.Text>
      </Flex>
      {routeFailure ? (
        <Alert type="error" showIcon title={routeFailure.message} style={{ marginTop: 16 }} />
      ) : null}
      {finalityFailure ? (
        <Alert type="error" showIcon title={finalityFailure.message} style={{ marginTop: 16 }} />
      ) : null}
    </Card>
  );
}
```

`index.ts`: `export { DocumentTypeStatusRoute } from './DocumentTypeStatusRoute';`

- [ ] **Крок 2: підключити секцію до картки**

У `DocumentTypeCardPage.tsx` додати імпорт `import { DocumentTypeStatusRoute } from '../../ui/DocumentTypeStatusRoute';` і четвертим елементом `Flex`:

```tsx
        <DocumentTypeStatusRoute documentTypeId={documentType.id} />
```

- [ ] **Крок 3: гейт і ручна перевірка**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`, далі `pnpm start`.
Перевірити вручну: маршрут наявного типу показано в порядку кроків; «Вгору»/«Вниз» міняють порядок, «Зберегти маршрут» лишає новий порядок після переходу на іншу вкладку й назад; доданий у маршрут статус зʼявляється у виборі статусу документа цього типу; перемикач «Завершальний» доступний лише для збережених кроків і після ввімкнення робить документ завершеним у фільтрі списку документів; спроба прибрати статус, який уже стоїть на якомусь документі, показує відмову `STATUS_CONFIGURATION_IN_USE`; порожній маршрут не зберігається — кнопка вимкнена.

- [ ] **Крок 4: коміт**

```bash
git add src/features/document-types
git commit -m "feat(document-types): add status route editor with ordering and finality"
```

---

### Задача 7: вкладка «Типи документів» і двофазне створення

**Файли:**
- Створити: `src/features/document-types/lib/requirements-summary.ts`
- Створити: `src/features/document-types/ui/DocumentTypeCreateModal/{DocumentTypeCreateModal.tsx,index.ts}`
- Створити: `src/features/document-types/ui/DocumentTypeSection/{DocumentTypeSection.tsx,index.ts}`
- Змінити: `src/features/document-types/index.ts`
- Змінити: `src/features/settings/model/settings-tab.ts`, `src/features/settings/pages/SettingsPage/SettingsPage.tsx`

**Інтерфейси:**
- Віддає: `DocumentTypeSection` без пропсів; `requirementsSummary(documentType: DocumentTypeDto): string`.

- [ ] **Крок 1: короткий перелік реквізитів**

Створити `src/features/document-types/lib/requirements-summary.ts`:

```ts
import type { DocumentTypeDto } from '../../../shared/contracts';

// Рядок таблиці показує реквізити переліком, а не чотирма колонками прапорців: колонки зайняли б
// ширину, яку таблиця віддає назві типу.
export function requirementsSummary(documentType: DocumentTypeDto): string {
  const required = [
    documentType.requiresNumber ? 'номер' : null,
    documentType.requiresDocumentDate ? 'дата' : null,
    documentType.requiresRegister ? 'журнал' : null,
    documentType.requiresRegisterEntryNumber ? 'номер запису' : null,
  ].filter((label): label is string => label !== null);

  return required.length === 0 ? 'Немає' : required.join(', ');
}
```

- [ ] **Крок 2: модалка створення**

Створити `DocumentTypeCreateModal.tsx` — бере рівно те, що приймає канал `create`.

```tsx
import { Alert, Checkbox, Flex, Form, Input, Modal, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  documentTypeCreateSchema,
  type DocumentTypeCreateValues,
} from '../../model/document-type-forms';

type DocumentTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: DocumentTypeCreateValues) => void;
  readonly onCancel: () => void;
};

const requirementFields = [
  { name: 'requirements.requiresNumber', label: 'Номер документа' },
  { name: 'requirements.requiresDocumentDate', label: 'Дата документа' },
  { name: 'requirements.requiresRegister', label: 'Журнал реєстрації' },
  { name: 'requirements.requiresRegisterEntryNumber', label: 'Номер запису в журналі' },
] as const;

export function DocumentTypeCreateModal({
  open,
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: DocumentTypeCreateModalProps) {
  const { control, handleSubmit, formState } = useForm<DocumentTypeCreateValues>({
    resolver: zodResolver(documentTypeCreateSchema),
    defaultValues: {
      name: '',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: true,
        requiresRegisterEntryNumber: true,
      },
    },
  });

  return (
    <Modal
      open={open}
      title="Створити тип документа"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => void handleSubmit(onSubmit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form layout="vertical">
        <Form.Item
          label="Назва"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
        </Form.Item>
        <Form.Item label="Спричиняє рух майна">
          <Controller
            name="causesMovement"
            control={control}
            render={({ field }) => <Switch checked={field.value} onChange={field.onChange} />}
          />
        </Form.Item>
        <Form.Item label="Обовʼязкові реквізити">
          <Flex vertical gap="small">
            {requirementFields.map((requirement) => (
              <Controller
                key={requirement.name}
                name={requirement.name}
                control={control}
                render={({ field }) => (
                  <Checkbox
                    checked={field.value}
                    onChange={(event) => field.onChange(event.target.checked)}
                  >
                    {requirement.label}
                  </Checkbox>
                )}
              />
            ))}
          </Flex>
        </Form.Item>
      </Form>
      <Typography.Text type="secondary">
        Маршрут статусів налаштовується на картці типу одразу після створення: типом без жодного
        статусу документи створювати не можна.
      </Typography.Text>
      {errorMessage ? (
        <Alert type="error" showIcon title={errorMessage} style={{ marginTop: 16 }} />
      ) : null}
    </Modal>
  );
}
```

`index.ts`: `export { DocumentTypeCreateModal } from './DocumentTypeCreateModal';`

- [ ] **Крок 3: панель вкладки**

Створити `DocumentTypeSection.tsx`. Назва — посилання на картку: посилається сама ідентичність, дія-дублікат «Відкрити» не додається (рішення 54). Деактивація живе тут і лише тут — на картці її немає, щоб не було двох однакових дій на одну ціль.

```tsx
import { Link, useNavigate } from '@tanstack/react-router';
import { Alert, Button, Empty, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useCreateDocumentType,
  useDeactivateDocumentType,
  useDocumentTypes,
} from '../../api/document-type-api';
import { requirementsSummary } from '../../lib/requirements-summary';
import { DocumentTypeCreateModal } from '../DocumentTypeCreateModal';

export function DocumentTypeSection() {
  const catalog = useDocumentTypes(true);
  const creation = useCreateDocumentType();
  const deactivation = useDeactivateDocumentType();
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  const [modalSession, setModalSession] = useState(0);

  function openCreate(): void {
    creation.reset();
    setModalSession((session) => session + 1);
    setIsCreating(true);
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типів документів…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={
          publicErrorOf(catalog.error, 'Не вдалося завантажити типи документів')?.message
        }
      />
    );
  }

  const columns: ColumnsType<DocumentTypeDto> = [
    {
      title: 'Назва',
      render: (_, record) => (
        <Link to="/document-types/$documentTypeId" params={{ documentTypeId: record.id }}>
          {record.name}
        </Link>
      ),
    },
    { title: 'Спричиняє рух', render: (_, record) => (record.causesMovement ? 'Так' : 'Ні') },
    { title: 'Обовʼязкові реквізити', render: (_, record) => requirementsSummary(record) },
    {
      title: 'Стан',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний тип">Неактивний</Tag>,
    },
    {
      title: 'Дії',
      render: (_, record) =>
        record.isActive ? (
          <Popconfirm
            title={`Деактивувати «${record.name}»?`}
            description={
              'Деактивований тип не пропонується для нових документів і не може бути підставою. ' +
              'Повернути його активним не можна — доведеться створити тип наново.'
            }
            okText="Деактивувати"
            cancelText="Скасувати"
            onConfirm={() =>
              void deactivation.mutateAsync({ documentTypeId: record.id }).catch(() => undefined)
            }
          >
            <Button
              type="link"
              danger
              loading={
                deactivation.isPending && deactivation.variables?.documentTypeId === record.id
              }
            >
              Деактивувати
            </Button>
          </Popconfirm>
        ) : null,
    },
  ];

  const deactivateFailure = !deactivation.isPending
    ? (publicErrorOf(deactivation.error, 'Не вдалося деактивувати тип документа')?.message ?? null)
    : null;

  return (
    <section aria-labelledby="document-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Typography.Title id="document-types-title" level={4} style={{ margin: 0 }}>
          Типи документів
        </Typography.Title>
        <Button type="primary" onClick={openCreate}>
          Створити тип документа
        </Button>
      </Flex>
      {deactivateFailure ? (
        <Alert type="error" showIcon title={deactivateFailure} style={{ marginBottom: 16 }} />
      ) : null}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={catalog.data ?? []}
        pagination={false}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів документів ще немає">
              <Button onClick={openCreate}>Створити тип документа</Button>
            </Empty>
          ),
        }}
      />
      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
        Назва, ознака руху, обовʼязкові реквізити й маршрут статусів редагуються на картці типу —
        відкрийте її назвою в переліку.
      </Typography.Text>
      <DocumentTypeCreateModal
        key={modalSession}
        open={isCreating}
        confirmLoading={creation.isPending}
        errorMessage={
          publicErrorOf(creation.error, 'Не вдалося створити тип документа')?.message ?? null
        }
        onSubmit={(values) =>
          void creation
            .mutateAsync({
              name: values.name,
              causesMovement: values.causesMovement,
              requirements: values.requirements,
            })
            .then((created) => {
              // Друга фаза: `create` статусів не приймає, а тип без статусів §5.2 забороняє — тож
              // екран веде на картку, де стан «маршрут не налаштовано» видно одразу (прецедент
              // створення майна з початковим залишком, рішення 23–24).
              setIsCreating(false);
              void navigate({
                to: '/document-types/$documentTypeId',
                params: { documentTypeId: created.id },
              });
            })
            .catch(() => undefined)
        }
        onCancel={() => setIsCreating(false)}
      />
    </section>
  );
}
```

`index.ts`: `export { DocumentTypeSection } from './DocumentTypeSection';`

Дописати в `src/features/document-types/index.ts`:

```ts
export { DocumentTypeSection } from './ui/DocumentTypeSection';
```

- [ ] **Крок 4: вкладка в налаштуваннях**

У `settings-tab.ts` додати `'document-types'` другим значенням переліку (одразу після `'operation-types'`).

У `SettingsPage.tsx` додати імпорт `import { DocumentTypeSection } from '../../../document-types';` і другий елемент `items`:

```tsx
          {
            key: 'document-types',
            label: 'Типи документів',
            children: <DocumentTypeSection />,
          },
```

- [ ] **Крок 5: гейт і ручна перевірка**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`, далі `pnpm start`.
Перевірити вручну: вкладка «Типи документів» показує шість початкових типів; створення нового типу веде одразу на його картку з видимим «Маршрут статусів не налаштовано»; після налаштування маршруту новий тип доступний у формі створення документа; деактивований тип зникає з форми створення, але лишається у фільтрі списку документів і знаходить свої документи.

- [ ] **Крок 6: коміт**

```bash
git add src/features/document-types src/features/settings
git commit -m "feat(document-types): add settings tab with two-phase type creation"
```

---

### Задача 8: глухі кути §8.7

**Файли:**
- Змінити: `src/features/inventory/ui/InitialBalanceFields/InitialBalanceFields.tsx`
- Змінити: `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx`

**Інтерфейси:** нових немає — обидва місця дістають `Link` на вкладку налаштувань.

- [ ] **Крок 1: порожній перелік типів надходження**

У `InitialBalanceFields.tsx` замінити коментар і речення без дії:

```tsx
        {/* §8.7: перешкода видима одразу і має дію — вкладка «Типи операцій» екрана налаштувань
            (пункт 9b), де тип надходження створюється. */}
        {operationTypes.isSuccess && incoming.length === 0 ? (
          <Typography.Text type="secondary">
            Активних типів надходження ще немає.{' '}
            <Link to="/settings" search={{ tab: 'operation-types' }}>
              Налаштувати типи операцій
            </Link>
          </Typography.Text>
        ) : null}
```

Додати імпорт `import { Link } from '@tanstack/react-router';`.

- [ ] **Крок 2: порожній перелік допустимих підстав**

У `BasisDocumentSelect.tsx` замінити блок `hasNoAllowedTypes`:

```tsx
      {hasNoAllowedTypes ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Для цього типу операції не налаштовано допустимих типів документів.{' '}
          <Link to="/settings" search={{ tab: 'operation-types' }}>
            Налаштувати допустимі підстави
          </Link>
        </Typography.Text>
      ) : null}
```

Додати імпорт `import { Link } from '@tanstack/react-router';`.

- [ ] **Крок 3: гейт і ручна перевірка**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`, далі `pnpm start`.
Перевірити вручну: деактивувати всі типи операцій із примітивом НАДХОДЖЕННЯ — майстер створення майна показує посилання, яке веде на вкладку «Типи операцій»; обрати тип операції без допустимих підстав — поле документа-підстави показує посилання на ту саму вкладку.

- [ ] **Крок 4: коміт**

```bash
git add src/features/inventory/ui/InitialBalanceFields src/features/documents/ui/BasisDocumentSelect
git commit -m "feat(inventory,documents): link empty configuration lists to the settings screen"
```

---

### Задача 9: приймальний прохід і документація

**Файли:**
- Змінити: `docs/status.md`, `docs/architecture.md`
- Видалити: `docs/superpowers/plans/2026-08-31-accounting-settings-type-constructors.md`

- [ ] **Крок 1: повний гейт**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікується: typecheck чистий; lint без помилок; backend-тести проходять усі, кількість файлів і тестів незмінна — зріз бекенду не чіпав.

- [ ] **Крок 2: ручний прохід за §15.15**

`pnpm start` і послідовно: створити статус «На погодженні» на вкладці «Статуси»; створити тип документа «Наказ» зі «спричиняє рух» і реквізитами номер + дата; на його картці скласти маршрут із двох статусів, другий позначити завершальним; створити тип операції «Надходження за наказом» із примітивом НАДХОДЖЕННЯ і допустимою підставою «Наказ»; створити документ типу «Наказ»; створити картку майна з початковим залишком, обравши новий тип надходження й цей документ підставою; переконатися, що операція проводиться, а залишок зʼявляється на картці майна.

- [ ] **Крок 3: ручний прохід за §15.16**

Перейменувати тип документа «Наказ» на «Наказ по частині» на картці типу, а статус «На погодженні» — на вкладці «Статуси»; відкрити раніше створений документ і переконатися, що обидві назви змінилися і в ньому, і в списку документів: конфігурація зберігається посиланням, а не копією.

- [ ] **Крок 4: оновити `docs/status.md`**

- Позначити пункт 9b виконаним у чек-лісті §5 з описом зробленого, рішеннями 67–74 і посиланнями на підрозділи `docs/architecture.md`.
- Оновити §3, рядок «§8.5 Налаштування обліку»: сім вкладок, дві з них конструктори; картка типу документа `/document-types/$documentTypeId`.
- Оновити §3, рядок «§8.7»: обидва глухі кути закрито; лишити в «не зроблено» лише те, що справді лишилось.
- Оновити §4: критерії 15 і 16 переходять у «виконано»; переглянути «частково» для 2, 3, 8, 18.
- Оновити §1 і §2 (рядки §5.1, §5.2): конфігурація тепер ведеться з інтерфейсу.
- Оновити дату звірки з кодом у шапці.

- [ ] **Крок 5: оновити `docs/architecture.md` §5.1**

Додати підрозділи — кожен абзац називає причину, а не переказує код:

- «Тип операції редагується в таблиці, тип документа — на картці» (рішення 68, 69): у типу операції кожен аспект — рівно один канал, тож рядок таблиці із самозбережними контролами не має часткової відмови; тип документа має впорядковану підколекцію, яку рядок не вміщає, тому дістає власний маршрут, що належить фічі-власниці.
- «Маршрут статусів — форма зі стрілками, завершальність — окремий негайний канал» (рішення 70): чому незбережений маршрут належить React Hook Form, а не `useState`, і чому перемикач завершальності вимкнений до збереження кроку.
- «Створення типу документа двофазне» (рішення 71): `create` статусів не приймає, а тип без статусів §5.2 забороняє — проміжний стан робиться видимим замість прихованого.
- «Фільтр документів бачить неактивні типи» (рішення 72): деактивація типу зʼявилася в цьому зрізі й одразу зробила б документи знятого типу незнайденими.
- «Деактивація типу — одна дія в одному місці» (рішення 73): дублікат дії на картці й у таблиці — той самий дефект, що прибрало рішення 54.
- «Глухий кут конфігурації веде на вкладку, а не в модалку» (рішення 74): тип операції й тип документа — не прості довідникові рядки; прецедент уже записано підрозділом «Створення типу документа лишається екрану налаштувань».

- [ ] **Крок 6: видалити план і закомітити документацію**

```bash
git rm docs/superpowers/plans/2026-08-31-accounting-settings-type-constructors.md
git add docs/status.md docs/architecture.md
git commit -m "docs: пункт 9b виконано — конструктори типів операцій і типів документів"
```
