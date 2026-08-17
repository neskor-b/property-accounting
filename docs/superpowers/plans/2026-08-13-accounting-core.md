# Accounting Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Landed. Do not execute — read for history only.** Verified on 2026-08-17: `src/domain/movement.ts`, the integer `quantity.ts`, `operation-type-repository.ts` with its SQLite adapter and `manage-operation-types.ts`, the rewritten `post-operation.ts` and the milli-unit IPC contracts are all in place, with `tests/unit/movement.test.ts`, `tests/unit/quantity.test.ts`, `tests/unit/accounting.test.ts`, `tests/integration/operation-types.test.ts` and `tests/integration/operation-service.test.ts` covering them.
>
> Two parts of the text are outdated by later plans, deliberately:
>
> - The migration task appends «migration 6» to `src/infrastructure/database/migrate.ts`. That file no longer exists — `docs/superpowers/plans/2026-08-14-document-configuration.md`, Task 2 replaced the migration chain with a single baseline DDL in `src/infrastructure/database/create-schema.ts` and removed Drizzle.
> - It creates `src/features/inventory/lib/formatQuantity.ts`, which `docs/superpowers/plans/2026-08-15-documents-screen.md`, Task 1 moves to `src/renderer/lib/format-quantity.ts` once a second feature needs it.
>
> `AGENTS.md`, referenced throughout, was removed in `d3e8a43`. The rules now live in `CLAUDE.md`, `docs/rules/backend.md` and `docs/rules/renderer.md`. References below are left as written, because rewriting a finished plan would falsify the record.

**Goal:** Replace the five hard-coded operation kinds with user-configurable operation types built on exactly three movement primitives, and move quantity to integer milli-units.

**Architecture:** The domain knows only `INCOMING | TRANSFER | OUTGOING`. An operation type is a row in `operation_types` that names one primitive and carries its document policy. The use case resolves the type to a primitive before calling the domain; the domain never sees a type id. Quantity becomes an integer count of thousandths; money stays in kopiykas; line totals are computed with `BigInt` and rounded half-up.

**Tech Stack:** TypeScript, Electron, better-sqlite3 + Drizzle, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-08-13-property-accounting-business-spec.md`
**Audit:** `docs/code-audit-2026-08-13.md`
**Rules:** `AGENTS.md`, `docs/architecture.md`

## Scope

This plan covers specification §3.2 (three primitives), §4.3 (quantity), §4.5 (movement rules), §5.1 (operation type constructor — data model and policy only).

Explicitly **out of scope**, deferred to later plans: allowed document types per operation type, signatories, copies, registration fields, configuration snapshots, the `causesMovement` flag on document types, the renderer rewrite, and configuration UI screens. This plan keeps the existing renderer compiling and running.

## Global Constraints

- All quantities are integers in milli-units (unit × 1000). All money is integers in kopiykas. Floating-point arithmetic is forbidden in `domain`, `application`, and `infrastructure`.
- The domain never imports React, Electron, Node.js, SQLite, or Drizzle.
- Expected failures return `Result<Value, Failure>` with a stable code. No thrown exceptions across architectural boundaries.
- Migrations are forward-only. Never edit an applied migration. The new migration is version 6.
- All user-facing messages are Ukrainian.
- Only three movement primitives may exist: `INCOMING`, `TRANSFER`, `OUTGOING`.
- Every command runs with `pnpm`.

---

### Task 1: Movement primitives in the domain

**Files:**
- Create: `src/domain/movement.ts`
- Test: `tests/unit/movement.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `type MovementPrimitive = 'INCOMING' | 'TRANSFER' | 'OUTGOING'`; `const movementPrimitives: readonly MovementPrimitive[]`; `function isMovementPrimitive(value: unknown): value is MovementPrimitive`

- [ ] **Step 1: Write the failing test**

Create `tests/unit/movement.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  isMovementPrimitive,
  movementPrimitives,
} from '../../src/domain/movement';

describe('movementPrimitives', () => {
  it('contains exactly three primitives', () => {
    expect(movementPrimitives).toEqual(['INCOMING', 'TRANSFER', 'OUTGOING']);
  });

  it.each(['INCOMING', 'TRANSFER', 'OUTGOING'])(
    'recognises %s as a primitive',
    (value) => {
      expect(isMovementPrimitive(value)).toBe(true);
    },
  );

  it.each(['OPENING', 'RECEIPT', 'WRITEOFF', '', null, undefined, 7])(
    'rejects %j',
    (value) => {
      expect(isMovementPrimitive(value)).toBe(false);
    },
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/unit/movement.test.ts`
Expected: FAIL — cannot resolve `../../src/domain/movement`

- [ ] **Step 3: Write minimal implementation**

Create `src/domain/movement.ts`:

```ts
/**
 * The complete set of ways a balance can change. Adding a fourth primitive is a
 * specification change, not a feature: user-created operation types choose one
 * of these, they never define new movement behaviour.
 */
export type MovementPrimitive = 'INCOMING' | 'TRANSFER' | 'OUTGOING';

export const movementPrimitives: readonly MovementPrimitive[] = [
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
];

export function isMovementPrimitive(
  value: unknown,
): value is MovementPrimitive {
  return (
    typeof value === 'string' &&
    movementPrimitives.includes(value as MovementPrimitive)
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run tests/unit/movement.test.ts`
Expected: PASS — 10 tests

- [ ] **Step 5: Commit**

```bash
git add src/domain/movement.ts tests/unit/movement.test.ts
git commit -m "feat(domain): introduce the three movement primitives"
```

---

### Task 2: Quantity in milli-units and half-up line totals

**Files:**
- Modify: `src/domain/quantity.ts` (full rewrite)
- Modify: `src/domain/inventory.ts:66-111` (`LineTotalInput`, `calculateLineTotal`), `src/domain/inventory.ts:60-64` (`BalanceDelta`)
- Test: `tests/unit/quantity.test.ts` (create)
- Test: `tests/unit/accounting.test.ts` (existing — will not compile yet; Task 3 fixes it)

**Interfaces:**
- Consumes: `Result`, `ok`, `err` from `src/domain/result.ts`
- Produces:
  - `const quantityScale = 1000`
  - `const maximumQuantityMilli = 1_000_000_000_000`
  - `type QuantityError = { code: 'QUANTITY_NOT_INTEGER' | 'QUANTITY_NOT_POSITIVE' | 'QUANTITY_TOO_LARGE'; message: string }`
  - `function validateQuantityMilli(quantityMilli: number): Result<void, QuantityError>`
  - `type LineTotalInput = { unitPriceMinor: number; quantityMilli: number }`
  - `function calculateLineTotal(input: LineTotalInput): Result<number, LineTotalError>`
  - `type BalanceDelta = { inventoryItemId: string; holder: Holder; quantityDeltaMilli: number }`

- [ ] **Step 1: Write the failing test**

Create `tests/unit/quantity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { calculateLineTotal } from '../../src/domain/inventory';
import {
  maximumQuantityMilli,
  quantityScale,
  validateQuantityMilli,
} from '../../src/domain/quantity';

describe('validateQuantityMilli', () => {
  it('accepts one whole unit', () => {
    expect(validateQuantityMilli(quantityScale)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('accepts the smallest representable quantity', () => {
    expect(validateQuantityMilli(1).ok).toBe(true);
  });

  it('rejects zero', () => {
    const result = validateQuantityMilli(0);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });

  it('rejects a negative quantity', () => {
    const result = validateQuantityMilli(-1);
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });

  it('rejects a fractional milli-unit', () => {
    const result = validateQuantityMilli(1.5);
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_INTEGER',
    );
  });

  it('rejects a quantity above the maximum', () => {
    const result = validateQuantityMilli(maximumQuantityMilli + 1);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_TOO_LARGE');
  });
});

describe('calculateLineTotal', () => {
  it('multiplies price by whole units', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1250, quantityMilli: 3000 }),
    ).toEqual({ ok: true, value: 3750 });
  });

  it('handles a fractional quantity', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1000, quantityMilli: 2500 }),
    ).toEqual({ ok: true, value: 2500 });
  });

  it('rounds half up', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 500 }),
    ).toEqual({ ok: true, value: 1 });
  });

  it('rounds below half down', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 499 }),
    ).toEqual({ ok: true, value: 0 });
  });

  it('rejects a negative price', () => {
    const result = calculateLineTotal({
      unitPriceMinor: -1,
      quantityMilli: 1000,
    });
    expect(result.ok === false && result.error.code).toBe('UNIT_PRICE_NEGATIVE');
  });

  it('rejects a total beyond the safe integer range', () => {
    const result = calculateLineTotal({
      unitPriceMinor: Number.MAX_SAFE_INTEGER,
      quantityMilli: maximumQuantityMilli,
    });
    expect(result.ok === false && result.error.code).toBe(
      'LINE_TOTAL_OVERFLOW',
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/unit/quantity.test.ts`
Expected: FAIL — `validateQuantityMilli` is not exported

- [ ] **Step 3: Rewrite `src/domain/quantity.ts`**

```ts
import { err, ok, type Result } from './result';

/** Quantities are stored as integer thousandths of a unit. */
export const quantityScale = 1000;

/** One billion units. Bounds the product with price before the overflow check. */
export const maximumQuantityMilli = 1_000_000_000_000;

export type QuantityError = {
  readonly code:
    | 'QUANTITY_NOT_INTEGER'
    | 'QUANTITY_NOT_POSITIVE'
    | 'QUANTITY_TOO_LARGE';
  readonly message: string;
};

export function validateQuantityMilli(
  quantityMilli: number,
): Result<void, QuantityError> {
  if (!Number.isSafeInteger(quantityMilli)) {
    return err({
      code: 'QUANTITY_NOT_INTEGER',
      message: 'Кількість має бути цілим числом тисячних часток одиниці',
    });
  }
  if (quantityMilli <= 0) {
    return err({
      code: 'QUANTITY_NOT_POSITIVE',
      message: 'Кількість має бути більшою за нуль',
    });
  }
  if (quantityMilli > maximumQuantityMilli) {
    return err({
      code: 'QUANTITY_TOO_LARGE',
      message: 'Кількість перевищує допустимий діапазон',
    });
  }

  return ok(undefined);
}
```

- [ ] **Step 4: Update `BalanceDelta` and `calculateLineTotal` in `src/domain/inventory.ts`**

Replace the `BalanceDelta` type (currently lines 60-64):

```ts
export type BalanceDelta = {
  inventoryItemId: string;
  holder: Holder;
  quantityDeltaMilli: number;
};
```

Replace the import on line 1 and everything from `LineTotalInput` to the end of the file:

```ts
import {
  quantityScale,
  validateQuantityMilli,
  type QuantityError,
} from './quantity';
```

```ts
export type LineTotalInput = {
  unitPriceMinor: number;
  quantityMilli: number;
};

export type LineTotalError =
  | QuantityError
  | {
      readonly code:
        | 'UNIT_PRICE_NOT_INTEGER'
        | 'UNIT_PRICE_NEGATIVE'
        | 'LINE_TOTAL_OVERFLOW';
      readonly message: string;
    };

const scale = BigInt(quantityScale);

/** Half-up rounding of a non-negative rational to the nearest kopiyka. */
function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function calculateLineTotal(
  input: LineTotalInput,
): Result<number, LineTotalError> {
  if (!Number.isSafeInteger(input.unitPriceMinor)) {
    return err({
      code: 'UNIT_PRICE_NOT_INTEGER',
      message: 'Ціна за одиницю має бути цілим безпечним числом',
    });
  }
  if (input.unitPriceMinor < 0) {
    return err({
      code: 'UNIT_PRICE_NEGATIVE',
      message: 'Ціна за одиницю не може бути від’ємною',
    });
  }

  const quantityValidation = validateQuantityMilli(input.quantityMilli);
  if (!quantityValidation.ok) {
    return quantityValidation;
  }

  const lineTotalMinor = roundHalfUp(
    BigInt(input.unitPriceMinor) * BigInt(input.quantityMilli),
    scale,
  );
  if (lineTotalMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    return err({
      code: 'LINE_TOTAL_OVERFLOW',
      message: 'Сума рядка перевищує безпечний числовий діапазон',
    });
  }

  return ok(Number(lineTotalMinor));
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run tests/unit/quantity.test.ts`
Expected: PASS — 12 tests

Note: `pnpm typecheck` will still fail because `accounting.ts` and the operation tests reference the old names. Task 3 resolves this.

- [ ] **Step 6: Commit**

```bash
git add src/domain/quantity.ts src/domain/inventory.ts tests/unit/quantity.test.ts
git commit -m "feat(domain): store quantity in milli-units and round line totals half-up"
```

---

### Task 3: Delta calculation on primitives, drafts removed

**Files:**
- Modify: `src/domain/operations.ts` (full rewrite)
- Modify: `src/domain/accounting.ts` (full rewrite)
- Test: `tests/unit/accounting.test.ts` (rewrite)

**Interfaces:**
- Consumes: `MovementPrimitive` (Task 1), `validateQuantityMilli` (Task 2), `BalanceDelta` with `quantityDeltaMilli` (Task 2), `Holder`, `isValidCalendarDate`
- Produces:
  - `type OperationState = 'DRAFT' | 'POSTED'`
  - `type OperationLine = { inventoryItemId: string; quantityMilli: number }`
  - `type PostedMovement = { primitive: MovementPrimitive; operationDate: string; source: Holder | null; destination: Holder | null; lines: OperationLine[] }`
  - `type OperationDraft = { operationTypeId: string; state: OperationState; operationDate: string; note: string | null; documentId: string | null; source: Holder | null; destination: Holder | null; lines: OperationLine[] }`
  - `function calculateDeltas(movement: PostedMovement): Result<BalanceDelta[], DomainError>`
  - `type DomainError` — same codes as before minus `SOURCE_NOT_ALLOWED` and `DOCUMENT_NOT_ALLOWED` (both became configuration policy)

- [ ] **Step 1: Rewrite `src/domain/operations.ts`**

```ts
import type { Holder } from './inventory';
import type { MovementPrimitive } from './movement';

export type OperationState = 'DRAFT' | 'POSTED';

export type OperationLine = {
  inventoryItemId: string;
  quantityMilli: number;
};

/**
 * What the domain needs to compute balance deltas. It carries a primitive, not
 * an operation type id: the domain must not know that types are configurable.
 */
export type PostedMovement = {
  primitive: MovementPrimitive;
  operationDate: string;
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};

/** What the user submits and what is persisted, draft or posted. */
export type OperationDraft = {
  operationTypeId: string;
  state: OperationState;
  operationDate: string;
  note: string | null;
  documentId: string | null;
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};
```

- [ ] **Step 2: Write the failing test**

Replace `tests/unit/accounting.test.ts` entirely:

```ts
import { describe, expect, it } from 'vitest';
import { calculateDeltas } from '../../src/domain/accounting';
import type { BalanceDelta, Holder } from '../../src/domain/inventory';
import type { MovementPrimitive } from '../../src/domain/movement';
import type { PostedMovement } from '../../src/domain/operations';

const warehouse: Holder = { locationId: 'warehouse', personId: null };
const unitA: Holder = { locationId: 'unit-a', personId: 'person-a' };

type MovementFixture = {
  primitive: MovementPrimitive;
  source: Holder | null;
  destination: Holder | null;
  quantityMilli: number;
};

function movement(fixture: MovementFixture): PostedMovement {
  return {
    primitive: fixture.primitive,
    operationDate: '2026-08-13',
    source: fixture.source,
    destination: fixture.destination,
    lines: [
      { inventoryItemId: 'inventory-a', quantityMilli: fixture.quantityMilli },
    ],
  };
}

function totalByItem(deltas: BalanceDelta[]): Record<string, number> {
  return deltas.reduce<Record<string, number>>((sums, delta) => {
    sums[delta.inventoryItemId] =
      (sums[delta.inventoryItemId] ?? 0) + delta.quantityDeltaMilli;
    return sums;
  }, {});
}

describe('calculateDeltas', () => {
  it('adds quantity to the destination for INCOMING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: warehouse,
        quantityMilli: 2500,
      }),
    );

    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDeltaMilli: 2500,
        },
      ],
    });
  });

  it('subtracts quantity from the source for OUTGOING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'OUTGOING',
        source: warehouse,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDeltaMilli: -1000,
        },
      ],
    });
  });

  it('leaves the total unchanged for TRANSFER', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'TRANSFER',
        source: warehouse,
        destination: unitA,
        quantityMilli: 1500,
      }),
    );

    expect(result.ok).toBe(true);
    expect(result.ok && totalByItem(result.value)).toEqual({
      'inventory-a': 0,
    });
    expect(result.ok && result.value).toHaveLength(2);
  });

  it('requires a destination for INCOMING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe(
      'DESTINATION_REQUIRED',
    );
  });

  it('requires a source for OUTGOING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'OUTGOING',
        source: null,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe('SOURCE_REQUIRED');
  });

  it('rejects a transfer between identical holders', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'TRANSFER',
        source: warehouse,
        destination: { locationId: 'warehouse', personId: null },
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe('SAME_ENDPOINT');
  });

  it.each(['2026-02-29', '2026-2-03', '2026-01-01T00:00:00.000Z'])(
    'rejects invalid operation date %j',
    (operationDate) => {
      const result = calculateDeltas({
        ...movement({
          primitive: 'INCOMING',
          source: null,
          destination: warehouse,
          quantityMilli: 1000,
        }),
        operationDate,
      });

      expect(result.ok === false && result.error.code).toBe(
        'OPERATION_DATE_INVALID',
      );
    },
  );

  it('rejects an operation without lines', () => {
    const result = calculateDeltas({
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [],
    });

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_LINES_REQUIRED',
    );
  });

  it('rejects a duplicated inventory item', () => {
    const result = calculateDeltas({
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [
        { inventoryItemId: 'inventory-a', quantityMilli: 1000 },
        { inventoryItemId: 'inventory-a', quantityMilli: 2000 },
      ],
    });

    expect(result.ok === false && result.error.code).toBe(
      'DUPLICATE_INVENTORY_ITEM',
    );
  });

  it('rejects a non-positive quantity', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: warehouse,
        quantityMilli: 0,
      }),
    );

    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm exec vitest run tests/unit/accounting.test.ts`
Expected: FAIL — `calculateDeltas` still expects `OperationDraft` with `kind`

- [ ] **Step 4: Rewrite `src/domain/accounting.ts`**

```ts
import type { BalanceDelta, Holder } from './inventory';
import type { OperationLine, PostedMovement } from './operations';
import { validateQuantityMilli, type QuantityError } from './quantity';
import { err, ok, type Result } from './result';
import { isValidCalendarDate } from './calendar-date';

export type DomainError =
  | QuantityError
  | {
      readonly code:
        | 'OPERATION_LINES_REQUIRED'
        | 'OPERATION_DATE_INVALID'
        | 'INVENTORY_ITEM_ID_REQUIRED'
        | 'DUPLICATE_INVENTORY_ITEM'
        | 'SOURCE_REQUIRED'
        | 'DESTINATION_REQUIRED'
        | 'SAME_ENDPOINT';
      readonly message: string;
    };

const accountingErrors = {
  operationDateInvalid: (): DomainError => ({
    code: 'OPERATION_DATE_INVALID',
    message: 'Дата операції має бути календарною датою у форматі YYYY-MM-DD',
  }),
  operationLinesRequired: (): DomainError => ({
    code: 'OPERATION_LINES_REQUIRED',
    message: 'Операція має містити щонайменше один рядок майна',
  }),
  inventoryItemIdRequired: (): DomainError => ({
    code: 'INVENTORY_ITEM_ID_REQUIRED',
    message: 'Інвентарний номер є обов’язковим',
  }),
  duplicateInventoryItem: (): DomainError => ({
    code: 'DUPLICATE_INVENTORY_ITEM',
    message: 'Інвентарний номер не можна дублювати в операції',
  }),
  sourceRequired: (): DomainError => ({
    code: 'SOURCE_REQUIRED',
    message: 'Для операції потрібно вказати джерело',
  }),
  destinationRequired: (): DomainError => ({
    code: 'DESTINATION_REQUIRED',
    message: 'Для операції потрібно вказати отримувача',
  }),
  sameEndpoint: (): DomainError => ({
    code: 'SAME_ENDPOINT',
    message: 'Джерело й отримувач мають відрізнятися',
  }),
} as const satisfies Record<string, () => DomainError>;

function validateLines(lines: OperationLine[]): Result<void, DomainError> {
  if (lines.length === 0) {
    return err(accountingErrors.operationLinesRequired());
  }

  const encounteredInventoryItemIds = new Set<string>();

  for (const line of lines) {
    if (line.inventoryItemId.trim().length === 0) {
      return err(accountingErrors.inventoryItemIdRequired());
    }
    if (encounteredInventoryItemIds.has(line.inventoryItemId)) {
      return err(accountingErrors.duplicateInventoryItem());
    }
    const quantityValidation = validateQuantityMilli(line.quantityMilli);
    if (!quantityValidation.ok) {
      return quantityValidation;
    }

    encounteredInventoryItemIds.add(line.inventoryItemId);
  }

  return ok(undefined);
}

function holdersAreEqual(source: Holder, destination: Holder): boolean {
  return (
    source.locationId === destination.locationId &&
    source.personId === destination.personId
  );
}

function creditDeltas(
  lines: OperationLine[],
  destination: Holder,
): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: destination,
    quantityDeltaMilli: line.quantityMilli,
  }));
}

function debitDeltas(lines: OperationLine[], source: Holder): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: source,
    quantityDeltaMilli: -line.quantityMilli,
  }));
}

/**
 * Computes the balance effect of a movement that is being posted. Drafts never
 * reach this function: whether to apply an effect is the use case's decision.
 */
export function calculateDeltas(
  movement: PostedMovement,
): Result<BalanceDelta[], DomainError> {
  if (!isValidCalendarDate(movement.operationDate)) {
    return err(accountingErrors.operationDateInvalid());
  }

  const lineValidation = validateLines(movement.lines);
  if (!lineValidation.ok) {
    return lineValidation;
  }

  switch (movement.primitive) {
    case 'INCOMING':
      if (!movement.destination) {
        return err(accountingErrors.destinationRequired());
      }
      return ok(creditDeltas(movement.lines, movement.destination));

    case 'OUTGOING':
      if (!movement.source) {
        return err(accountingErrors.sourceRequired());
      }
      return ok(debitDeltas(movement.lines, movement.source));

    case 'TRANSFER':
      if (!movement.source) {
        return err(accountingErrors.sourceRequired());
      }
      if (!movement.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (holdersAreEqual(movement.source, movement.destination)) {
        return err(accountingErrors.sameEndpoint());
      }
      return ok([
        ...debitDeltas(movement.lines, movement.source),
        ...creditDeltas(movement.lines, movement.destination),
      ]);
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run tests/unit/accounting.test.ts tests/unit/quantity.test.ts tests/unit/movement.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/domain/operations.ts src/domain/accounting.ts tests/unit/accounting.test.ts
git commit -m "feat(domain): compute deltas from movement primitives instead of operation kinds"
```

---

### Task 4: Schema version 6 — operation types and milli-unit data

**Files:**
- Modify: `src/infrastructure/database/migrate.ts` (append migration 6 to the `migrations` array, after the version 5 entry)
- Modify: `src/infrastructure/database/schema.ts`
- Test: `tests/integration/database-schema.test.ts` (add cases)

**Interfaces:**
- Consumes: nothing from earlier tasks (SQL and Drizzle definitions only)
- Produces: table `operation_types` with columns `id, name, primitive, basis_document_required, is_active, created_at, updated_at`; `operations.operation_type_id`; `operation_lines.quantity_milli`; `balances.quantity_milli`; unconditional unique index `inventory_number_unique`
- Produces (Drizzle): `operationTypes` exported from `schema.ts`; `operations.operationTypeId`; `operationLines.quantityMilli`; `balances.quantityMilli`

Seed operation type ids are stable strings and are referenced by later tasks: `opening`, `receipt-external`, `issue-to-unit`, `transfer-to-other-unit`, `write-off`, `issue-consumables`.

- [ ] **Step 1: Write the failing test**

Append to `tests/integration/database-schema.test.ts` — follow the existing file's helper for opening a migrated in-memory database; if it exposes a different helper name, use that one:

```ts
describe('schema version 6', () => {
  it('seeds six operation types mapped to three primitives', () => {
    const sqlite = createMigratedDatabase();
    const rows = sqlite
      .prepare('SELECT id, primitive FROM operation_types ORDER BY id')
      .all() as { id: string; primitive: string }[];

    expect(rows).toEqual([
      { id: 'issue-consumables', primitive: 'OUTGOING' },
      { id: 'issue-to-unit', primitive: 'TRANSFER' },
      { id: 'opening', primitive: 'INCOMING' },
      { id: 'receipt-external', primitive: 'INCOMING' },
      { id: 'transfer-to-other-unit', primitive: 'OUTGOING' },
      { id: 'write-off', primitive: 'OUTGOING' },
    ]);
  });

  it('rejects a fourth primitive', () => {
    const sqlite = createMigratedDatabase();

    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO operation_types (id, name, primitive, basis_document_required)
           VALUES ('bogus', 'Вигадка', 'REVALUATION', 0)`,
        )
        .run(),
    ).toThrow();
  });

  it('rejects a reused inventory number even when the card is archived', () => {
    const sqlite = createMigratedDatabase();
    sqlite
      .prepare(
        `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor, is_active)
         VALUES ('a', '000123', 'Річ', 'шт', 100, 0)`,
      )
      .run();

    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor, is_active)
           VALUES ('b', '000123', 'Інша річ', 'шт', 100, 1)`,
        )
        .run(),
    ).toThrow();
  });

  it('rejects a fractional quantity', () => {
    const sqlite = createMigratedDatabase();

    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO balances (inventory_item_id, location_id, quantity_milli)
           VALUES ('a', 'l', 1.5)`,
        )
        .run(),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/integration/database-schema.test.ts`
Expected: FAIL — `no such table: operation_types`

- [ ] **Step 3: Append migration 6 to `src/infrastructure/database/migrate.ts`**

Insert this object into the `migrations` array immediately after the version 5 entry:

```ts
  {
    version: 6,
    sql: `
      CREATE TABLE operation_types (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        primitive TEXT NOT NULL
          CONSTRAINT operation_type_primitive_valid
            CHECK (primitive IN ('INCOMING', 'TRANSFER', 'OUTGOING')),
        basis_document_required INTEGER NOT NULL DEFAULT 0
          CONSTRAINT operation_type_basis_document_required_boolean
            CHECK (basis_document_required IN (0, 1)),
        is_active INTEGER NOT NULL DEFAULT 1
          CONSTRAINT operation_type_is_active_boolean CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE UNIQUE INDEX operation_type_name_unique ON operation_types(name);

      INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES
        ('opening', 'Початковий залишок', 'INCOMING', 0),
        ('receipt-external', 'Надходження ззовні', 'INCOMING', 1),
        ('issue-to-unit', 'Видача в підрозділ', 'TRANSFER', 1),
        ('transfer-to-other-unit', 'Передача іншій частині', 'OUTGOING', 1),
        ('write-off', 'Списання', 'OUTGOING', 1),
        ('issue-consumables', 'Видача розхідників', 'OUTGOING', 1);

      DROP TABLE operation_kind_policies;

      ALTER TABLE operations RENAME TO operations_v5;
      ALTER TABLE operation_lines RENAME TO operation_lines_v5;
      ALTER TABLE balances RENAME TO balances_v5;
      ALTER TABLE inventory_items RENAME TO inventory_items_v5;

      DROP TRIGGER operation_posted_at_insert_valid;
      DROP TRIGGER operation_posted_at_update_valid;

      CREATE TABLE operations (
        id TEXT PRIMARY KEY NOT NULL,
        operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
        state TEXT NOT NULL CONSTRAINT operation_state_valid
          CHECK (state IN ('DRAFT', 'POSTED')),
        operation_date TEXT NOT NULL,
        document_id TEXT REFERENCES documents(id),
        note TEXT,
        source_location_id TEXT REFERENCES locations(id),
        source_person_id TEXT REFERENCES responsible_people(id),
        destination_location_id TEXT REFERENCES locations(id),
        destination_person_id TEXT REFERENCES responsible_people(id),
        posted_at TEXT,
        edited_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO operations (
        id, operation_type_id, state, operation_date, document_id, note,
        source_location_id, source_person_id,
        destination_location_id, destination_person_id,
        posted_at, created_at, updated_at
      )
      SELECT
        id,
        CASE kind
          WHEN 'OPENING' THEN 'opening'
          WHEN 'RECEIPT' THEN 'receipt-external'
          WHEN 'TRANSFER' THEN 'issue-to-unit'
          WHEN 'WRITEOFF' THEN 'write-off'
          WHEN 'DISPOSAL' THEN 'transfer-to-other-unit'
        END,
        state, operation_date, document_id, note,
        source_location_id, source_person_id,
        destination_location_id, destination_person_id,
        posted_at, created_at, updated_at
      FROM operations_v5;

      CREATE TABLE inventory_items (
        id TEXT PRIMARY KEY NOT NULL,
        inventory_number TEXT NOT NULL,
        name TEXT NOT NULL,
        unit TEXT NOT NULL,
        unit_price_minor INTEGER NOT NULL
          CONSTRAINT inventory_unit_price_integer
            CHECK (typeof(unit_price_minor) = 'integer')
          CONSTRAINT inventory_unit_price_nonnegative CHECK (unit_price_minor >= 0),
        book_number TEXT,
        sheet TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO inventory_items
      SELECT * FROM inventory_items_v5;

      CREATE TABLE operation_lines (
        id TEXT PRIMARY KEY NOT NULL,
        operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        quantity_milli INTEGER NOT NULL
          CONSTRAINT operation_line_quantity_integer
            CHECK (typeof(quantity_milli) = 'integer')
          CONSTRAINT operation_line_quantity_positive CHECK (quantity_milli > 0),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli, created_at)
      SELECT id, operation_id, inventory_item_id, quantity * 1000, created_at
      FROM operation_lines_v5;

      CREATE TABLE balances (
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        location_id TEXT NOT NULL REFERENCES locations(id),
        responsible_person_id TEXT REFERENCES responsible_people(id),
        quantity_milli INTEGER NOT NULL
          CONSTRAINT balance_quantity_integer
            CHECK (typeof(quantity_milli) = 'integer')
          CONSTRAINT balance_quantity_nonnegative CHECK (quantity_milli >= 0),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli, updated_at)
      SELECT inventory_item_id, location_id, responsible_person_id, quantity * 1000, updated_at
      FROM balances_v5;

      DROP TABLE operation_lines_v5;
      DROP TABLE balances_v5;
      DROP TABLE operations_v5;
      DROP TABLE inventory_items_v5;

      CREATE UNIQUE INDEX inventory_number_unique
      ON inventory_items(inventory_number);

      CREATE UNIQUE INDEX balance_named_holder_unique
      ON balances(inventory_item_id, location_id, responsible_person_id)
      WHERE responsible_person_id IS NOT NULL;

      CREATE UNIQUE INDEX balance_unassigned_holder_unique
      ON balances(inventory_item_id, location_id)
      WHERE responsible_person_id IS NULL;

      CREATE TRIGGER operation_posted_at_insert_valid
      BEFORE INSERT ON operations
      WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
        OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
      BEGIN
        SELECT RAISE(ABORT, 'operation posted_at must match state');
      END;

      CREATE TRIGGER operation_posted_at_update_valid
      BEFORE UPDATE OF state, posted_at ON operations
      WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
        OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
      BEGIN
        SELECT RAISE(ABORT, 'operation posted_at must match state');
      END;
    `,
  },
```

Note on `inventory_items`: it is rebuilt only to drop the conditional unique index, since SQLite cannot alter an index in place. The column list is unchanged, which is why `INSERT INTO inventory_items SELECT * FROM inventory_items_v5` is safe here.

- [ ] **Step 4: Update `src/infrastructure/database/schema.ts`**

Add the new table before `operations`:

```ts
export const operationTypes = sqliteTable(
  'operation_types',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    primitive: text('primitive', {
      enum: ['INCOMING', 'TRANSFER', 'OUTGOING'],
    }).notNull(),
    basisDocumentRequired: integer('basis_document_required', {
      mode: 'boolean',
    })
      .notNull()
      .default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    uniqueIndex('operation_type_name_unique').on(table.name),
    check(
      'operation_type_primitive_valid',
      sql`${table.primitive} IN ('INCOMING', 'TRANSFER', 'OUTGOING')`,
    ),
    check(
      'operation_type_basis_document_required_boolean',
      sql`${table.basisDocumentRequired} IN (0, 1)`,
    ),
    check('operation_type_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);
```

In `inventoryItems`, replace the partial index with an unconditional one:

```ts
    uniqueIndex('inventory_number_unique').on(table.inventoryNumber),
```

In `operations`, replace the `kind` column and its check with:

```ts
    operationTypeId: text('operation_type_id')
      .notNull()
      .references(() => operationTypes.id),
```

and add after `postedAt`:

```ts
    editedAt: text('edited_at'),
```

In `operationLines` rename `quantity` to `quantityMilli: integer('quantity_milli')` and update both check names to `operation_line_quantity_integer` / `operation_line_quantity_positive` referencing `table.quantityMilli`.

In `balances` rename `quantity` to `quantityMilli: integer('quantity_milli')` and update both checks the same way.

Delete the `operationKindPolicies` table definition. Update the exported `schema` object: remove `operationKindPolicies`, add `operationTypes`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm exec vitest run tests/integration/database-schema.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/infrastructure/database/migrate.ts src/infrastructure/database/schema.ts tests/integration/database-schema.test.ts
git commit -m "feat(db): add configurable operation types and milli-unit quantities in schema v6"
```

---

### Task 5: Operation type repository

**Files:**
- Create: `src/application/ports/operation-type-repository.ts`
- Create: `src/infrastructure/database/sqlite-operation-type-repository.ts`
- Create: `src/application/use-cases/operations/manage-operation-types.ts`
- Delete: `src/application/ports/operation-policy-repository.ts`
- Delete: `src/infrastructure/database/sqlite-operation-policy-repository.ts`
- Delete: `src/application/use-cases/operations/manage-operation-policies.ts`
- Test: `tests/integration/operation-types.test.ts`

**Interfaces:**
- Consumes: `MovementPrimitive` (Task 1), `operationTypes` table (Task 4), `AppError` from `src/application/ports/operation-repository.ts`
- Produces:
  - `type OperationTypeDto = { id: string; name: string; primitive: MovementPrimitive; basisDocumentRequired: boolean; isActive: boolean; updatedAt: string }`
  - `interface OperationTypeQuery { find(operationTypeId: string): Result<OperationTypeDto, AppError> }`
  - `interface OperationTypeAdministration { list(includeInactive: boolean): Result<readonly OperationTypeDto[], AppError>; create(input: { name: string; primitive: MovementPrimitive; basisDocumentRequired: boolean }): Result<OperationTypeDto, AppError>; rename(operationTypeId: string, name: string): Result<OperationTypeDto, AppError>; setBasisDocumentRequired(operationTypeId: string, required: boolean): Result<OperationTypeDto, AppError>; deactivate(operationTypeId: string): Result<OperationTypeDto, AppError>; hasPostedOperations(operationTypeId: string): Result<boolean, AppError> }`
  - `class ManageOperationTypes` with methods `list`, `create`, `rename`, `setBasisDocumentRequired`, `deactivate`
- Adds to `AppError` in `src/application/ports/operation-repository.ts`:
  - `{ code: 'OPERATION_TYPE_NOT_FOUND'; message: string; operationTypeId: string }`
  - `{ code: 'OPERATION_TYPE_NAME_TAKEN'; message: string; name: string }`
  - `{ code: 'OPERATION_TYPE_PRIMITIVE_LOCKED'; message: string; operationTypeId: string }`
  - and removes the `operationKind` field from `BASIS_DOCUMENT_REQUIRED`, replacing it with `operationTypeId: string`

- [ ] **Step 1: Write the failing test**

Create `tests/integration/operation-types.test.ts`. Use the same migrated-database helper the other integration tests use:

```ts
import { describe, expect, it } from 'vitest';
import { ManageOperationTypes } from '../../src/application/use-cases/operations/manage-operation-types';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { createMigratedDatabase } from './helpers/database';

function createService(): ManageOperationTypes {
  return new ManageOperationTypes(
    new SqliteOperationTypeRepository(createMigratedDatabase()),
  );
}

describe('ManageOperationTypes', () => {
  it('lists the six seeded types', () => {
    const result = createService().list(false);

    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toHaveLength(6);
  });

  it('creates a type bound to a primitive', () => {
    const result = createService().create({
      name: 'Повернення з підрозділу',
      primitive: 'TRANSFER',
      basisDocumentRequired: true,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.primitive).toBe('TRANSFER');
  });

  it('rejects a duplicate name', () => {
    const result = createService().create({
      name: 'Списання',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
    });

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_TYPE_NAME_TAKEN',
    );
  });

  it('renames a type', () => {
    const result = createService().rename('write-off', 'Акт списання майна');

    expect(result.ok && result.value.name).toBe('Акт списання майна');
  });

  it('reports a missing type', () => {
    const result = createService().rename('no-such-type', 'Будь-що');

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_TYPE_NOT_FOUND',
    );
  });

  it('deactivates a type', () => {
    const service = createService();
    expect(service.deactivate('issue-consumables').ok).toBe(true);
    const active = service.list(false);
    expect(active.ok && active.value.map(({ id }) => id)).not.toContain(
      'issue-consumables',
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/integration/operation-types.test.ts`
Expected: FAIL — cannot resolve `manage-operation-types`

- [ ] **Step 3: Create the port**

Create `src/application/ports/operation-type-repository.ts`:

```ts
import type { MovementPrimitive } from '../../domain/movement';
import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type CreateOperationTypeInput = {
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
};

export interface OperationTypeQuery {
  find(operationTypeId: string): Result<OperationTypeDto, AppError>;
}

export interface OperationTypeAdministration {
  list(includeInactive: boolean): Result<readonly OperationTypeDto[], AppError>;
  create(input: CreateOperationTypeInput): Result<OperationTypeDto, AppError>;
  rename(
    operationTypeId: string,
    name: string,
  ): Result<OperationTypeDto, AppError>;
  setBasisDocumentRequired(
    operationTypeId: string,
    required: boolean,
  ): Result<OperationTypeDto, AppError>;
  deactivate(operationTypeId: string): Result<OperationTypeDto, AppError>;
  hasPostedOperations(operationTypeId: string): Result<boolean, AppError>;
}

export type OperationTypeRepository = OperationTypeQuery &
  OperationTypeAdministration;
```

- [ ] **Step 4: Extend `AppError`**

In `src/application/ports/operation-repository.ts`, replace the `BASIS_DOCUMENT_REQUIRED` member and add three new members:

```ts
  | {
      readonly code: 'BASIS_DOCUMENT_REQUIRED';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_NOT_FOUND';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_PRIMITIVE_LOCKED';
      readonly message: string;
      readonly operationTypeId: string;
    }
```

Also change the `OperationDto` shape: replace `readonly kind: OperationKind;` with `readonly operationTypeId: string;` and add `readonly editedAt: string | null;`. Remove the now-unused `OperationKind` import.

- [ ] **Step 5: Create the SQLite adapter**

Create `src/infrastructure/database/sqlite-operation-type-repository.ts`. Follow the transaction and error-mapping conventions already used in `sqlite-operation-policy-repository.ts` before deleting it — in particular, how it wraps `better-sqlite3` failures into `STORAGE_FAILURE`. The adapter implements every method of `OperationTypeRepository` against the `operation_types` table, plus:

```ts
  public hasPostedOperations(
    operationTypeId: string,
  ): Result<boolean, AppError> {
    return this.guard(() => {
      const row = this.sqlite
        .prepare(
          `SELECT 1 FROM operations
           WHERE operation_type_id = ? AND state = 'POSTED'
           LIMIT 1`,
        )
        .get(operationTypeId);
      return ok(row !== undefined);
    });
  }
```

`create` generates the id with `crypto.randomUUID()`. A `UNIQUE` violation on `operation_type_name_unique` maps to `OPERATION_TYPE_NAME_TAKEN`, never to `STORAGE_FAILURE`.

- [ ] **Step 6: Create the use case**

Create `src/application/use-cases/operations/manage-operation-types.ts`:

```ts
import type {
  CreateOperationTypeInput,
  OperationTypeAdministration,
  OperationTypeDto,
} from '../../ports/operation-type-repository';
import type { AppError } from '../../ports/operation-repository';
import type { Result } from '../../../domain/result';

/**
 * Tier 2. The primitive is deliberately absent from every mutator except
 * create: once an operation has been posted with a type, changing its
 * primitive would make historical balances irreproducible.
 */
export class ManageOperationTypes {
  public constructor(
    private readonly repository: OperationTypeAdministration,
  ) {}

  public list(
    includeInactive: boolean,
  ): Result<readonly OperationTypeDto[], AppError> {
    return this.repository.list(includeInactive);
  }

  public create(
    input: CreateOperationTypeInput,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.create({ ...input, name: input.name.trim() });
  }

  public rename(
    operationTypeId: string,
    name: string,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.rename(operationTypeId, name.trim());
  }

  public setBasisDocumentRequired(
    operationTypeId: string,
    required: boolean,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.setBasisDocumentRequired(operationTypeId, required);
  }

  public deactivate(
    operationTypeId: string,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.deactivate(operationTypeId);
  }
}
```

- [ ] **Step 7: Delete the replaced files**

```bash
git rm src/application/ports/operation-policy-repository.ts \
       src/infrastructure/database/sqlite-operation-policy-repository.ts \
       src/application/use-cases/operations/manage-operation-policies.ts
```

- [ ] **Step 8: Run test to verify it passes**

Run: `pnpm exec vitest run tests/integration/operation-types.test.ts`
Expected: PASS — 6 tests

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat(application): replace operation kind policies with configurable operation types"
```

---

### Task 6: Posting resolves the type and owns the draft decision

**Files:**
- Modify: `src/application/use-cases/operations/post-operation.ts` (full rewrite)
- Modify: `src/infrastructure/database/sqlite-operation-repository.ts`, `sqlite-operation-journal.ts`, `sqlite-balance-store.ts` — rename `quantity` to `quantityMilli`, `quantityDelta` to `quantityDeltaMilli`, `kind` to `operationTypeId`; set `edited_at` when replacing a posted operation
- Test: `tests/integration/operation-service.test.ts` (update fixtures)

**Interfaces:**
- Consumes: `calculateDeltas(movement: PostedMovement)` (Task 3), `OperationTypeQuery` (Task 5), `OperationRepository` (existing)
- Produces: `class PostOperation` with unchanged public method names — `execute`, `update`, `deletePosted`, `deleteDraft`, `setBasisDocument`

- [ ] **Step 1: Write the failing test**

Add to `tests/integration/operation-service.test.ts`:

```ts
it('does not touch balances when the operation is a draft', async () => {
  const { service, readBalance } = createOperationService();

  const result = await service.execute({
    operationTypeId: 'receipt-external',
    state: 'DRAFT',
    operationDate: '2026-08-13',
    note: null,
    documentId: null,
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000 }],
  });

  expect(result.ok).toBe(true);
  expect(readBalance('inventory-a', 'warehouse')).toBe(0);
});

it('rejects a posted operation whose type requires a basis document', async () => {
  const { service } = createOperationService();

  const result = await service.execute({
    operationTypeId: 'receipt-external',
    state: 'POSTED',
    operationDate: '2026-08-13',
    note: null,
    documentId: null,
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000 }],
  });

  expect(result.ok === false && result.error.code).toBe(
    'BASIS_DOCUMENT_REQUIRED',
  );
});

it('rejects an unknown operation type', async () => {
  const { service } = createOperationService();

  const result = await service.execute({
    operationTypeId: 'no-such-type',
    state: 'POSTED',
    operationDate: '2026-08-13',
    note: null,
    documentId: null,
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000 }],
  });

  expect(result.ok === false && result.error.code).toBe(
    'OPERATION_TYPE_NOT_FOUND',
  );
});
```

Update every existing fixture in this file: `kind: 'RECEIPT'` becomes `operationTypeId: 'receipt-external'`, `kind: 'OPENING'` becomes `operationTypeId: 'opening'`, `kind: 'TRANSFER'` becomes `operationTypeId: 'issue-to-unit'`, `kind: 'WRITEOFF'` becomes `operationTypeId: 'write-off'`, `kind: 'DISPOSAL'` becomes `operationTypeId: 'transfer-to-other-unit'`. Every `quantity: N` in a line becomes `quantityMilli: N * 1000`, and every expected balance is multiplied by 1000.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/integration/operation-service.test.ts`
Expected: FAIL — `PostOperation` still reads `draft.kind`

- [ ] **Step 3: Rewrite `src/application/use-cases/operations/post-operation.ts`**

```ts
import { calculateDeltas } from '../../../domain/accounting';
import type { BalanceDelta } from '../../../domain/inventory';
import type { OperationDraft } from '../../../domain/operations';
import { err, ok, type Result } from '../../../domain/result';
import type { OperationTypeQuery } from '../../ports/operation-type-repository';
import type {
  AppError,
  OperationDto,
  OperationRepository,
} from '../../ports/operation-repository';

/**
 * Tier 1. Resolves the configurable operation type to a movement primitive,
 * decides whether the draft produces any balance effect at all, and delegates
 * the transaction to the repository.
 */
export class PostOperation {
  public constructor(
    private readonly repository: OperationRepository,
    private readonly operationTypes: OperationTypeQuery,
  ) {}

  public execute(
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const prepared = this.prepare(draft);
    if (!prepared.ok) {
      return Promise.resolve(prepared);
    }

    return this.repository.post({ draft, deltas: prepared.value });
  }

  public update(
    operationId: string,
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const prepared = this.prepare(draft);
    if (!prepared.ok) {
      return Promise.resolve(prepared);
    }

    return this.repository.update({
      operationId,
      draft,
      deltas: prepared.value,
    });
  }

  public deletePosted(operationId: string): Promise<Result<void, AppError>> {
    return this.repository.deletePosted(operationId);
  }

  public deleteDraft(operationId: string): Promise<Result<void, AppError>> {
    return this.repository.deleteDraft(operationId);
  }

  public setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>> {
    return this.repository.setBasisDocument(operationId, documentId);
  }

  /**
   * A draft is validated but produces no deltas. Only a posted operation is
   * handed to the domain for a balance effect.
   */
  private prepare(
    draft: OperationDraft,
  ): Result<readonly BalanceDelta[], AppError> {
    const operationType = this.operationTypes.find(draft.operationTypeId);
    if (!operationType.ok) {
      return operationType;
    }

    if (draft.state === 'DRAFT') {
      return ok([]);
    }

    if (
      operationType.value.basisDocumentRequired &&
      draft.documentId === null
    ) {
      return err({
        code: 'BASIS_DOCUMENT_REQUIRED',
        message: 'Для проведення операції потрібен документ-підстава',
        operationTypeId: draft.operationTypeId,
      });
    }

    return calculateDeltas({
      primitive: operationType.value.primitive,
      operationDate: draft.operationDate,
      source: draft.source,
      destination: draft.destination,
      lines: draft.lines,
    });
  }
}
```

- [ ] **Step 4: Update the SQLite adapters**

In `sqlite-operation-repository.ts`, `sqlite-operation-journal.ts`, and `sqlite-balance-store.ts`:

- every SQL reference to `operations.kind` becomes `operations.operation_type_id`, and the corresponding DTO field becomes `operationTypeId`;
- every SQL reference to `operation_lines.quantity` and `balances.quantity` becomes `quantity_milli`, and the corresponding fields become `quantityMilli`;
- every `delta.quantityDelta` becomes `delta.quantityDeltaMilli`;
- `OperationDto` gains `editedAt`, read from `operations.edited_at`;
- in the `update` path, when the existing operation is `POSTED`, set `edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')` in the same statement that writes the new row.

Do not change the transaction structure: the repository still performs removal, validation, and reapplication inside the single transaction it already opens.

- [ ] **Step 5: Update `composition-root.ts`**

Replace the construction of the policy repository and `ManageOperationPolicies` with `SqliteOperationTypeRepository` and `ManageOperationTypes`, and pass the same repository instance to `PostOperation` as its `OperationTypeQuery`.

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm exec vitest run tests/integration tests/unit`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(application): resolve operation types to primitives when posting"
```

---

### Task 7: Contracts, IPC channels and preload

**Files:**
- Modify: `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/preload/accounting-api.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `ManageOperationTypes` (Task 5), the new `AppError` codes (Task 5), `OperationDto` with `operationTypeId` and `editedAt` (Task 5)
- Produces:
  - channels `operationTypeList`, `operationTypeCreate`, `operationTypeRename`, `operationTypeSetBasisDocumentRequired`, `operationTypeDeactivate`, replacing `operationPolicyList` and `operationPolicySetBasisDocumentRequired`
  - `window.accountingApi.operationTypes` with methods `list`, `create`, `rename`, `setBasisDocumentRequired`, `deactivate`
  - `PublicError['code']` gains `OPERATION_TYPE_NOT_FOUND`, `OPERATION_TYPE_NAME_TAKEN`, `OPERATION_TYPE_PRIMITIVE_LOCKED`, `QUANTITY_TOO_LARGE`

- [ ] **Step 1: Write the failing test**

Add to `tests/integration/ipc-handlers.test.ts`, matching the file's existing harness for building a registrar and a trusted event:

```ts
it('rejects an unknown movement primitive', async () => {
  const { handlers, trustedEvent } = createRegisteredHandlers();

  const result = await handlers.get('operation-type:create')!(trustedEvent, {
    name: 'Переоцінка',
    primitive: 'REVALUATION',
    basisDocumentRequired: false,
  });

  expect(result).toEqual({
    ok: false,
    error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
  });
});

it('rejects an operation line with a fractional quantity', async () => {
  const { handlers, trustedEvent } = createRegisteredHandlers();

  const result = await handlers.get('operation:post')!(trustedEvent, {
    operationTypeId: 'receipt-external',
    state: 'POSTED',
    operationDate: '2026-08-13',
    note: null,
    documentId: 'document-a',
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1.5 }],
  });

  expect(result.ok).toBe(false);
});

it('rejects an unknown field in an operation type request', async () => {
  const { handlers, trustedEvent } = createRegisteredHandlers();

  const result = await handlers.get('operation-type:rename')!(trustedEvent, {
    operationTypeId: 'write-off',
    name: 'Нова назва',
    primitive: 'INCOMING',
  });

  expect(result.ok).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL — channel `operation-type:create` is not registered

- [ ] **Step 3: Update `src/shared/schemas.ts`**

Replace `operationPolicyUpdateRequestSchema` with:

```ts
export const movementPrimitiveSchema = z.enum([
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
]);

export const operationTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  primitive: movementPrimitiveSchema,
  basisDocumentRequired: z.boolean(),
});

export const operationTypeRenameRequestSchema = z.strictObject({
  operationTypeId: z.string().min(1),
  name: z.string().trim().min(1),
});

export const operationTypeBasisDocumentRequestSchema = z.strictObject({
  operationTypeId: z.string().min(1),
  required: z.boolean(),
});

export const operationTypeListRequestSchema = z.strictObject({
  includeInactive: z.boolean().optional(),
});

export type OperationTypeCreateRequest = z.infer<
  typeof operationTypeCreateRequestSchema
>;
```

In the operation line schema, rename `quantity` to `quantityMilli` and constrain it:

```ts
const operationLineSchema = z.strictObject({
  inventoryItemId: z.string().min(1),
  quantityMilli: z.int().positive().max(1_000_000_000_000),
});
```

In `operationPostRequestSchema` and `operationUpdateRequestSchema`, replace the `kind` field with `operationTypeId: z.string().min(1)`.

- [ ] **Step 4: Update `src/shared/ipc/channels.ts` and `src/shared/contracts.ts`**

Remove `operationPolicyList` and `operationPolicySetBasisDocumentRequired`. Add:

```ts
  operationTypeList: 'operation-type:list',
  operationTypeCreate: 'operation-type:create',
  operationTypeRename: 'operation-type:rename',
  operationTypeSetBasisDocumentRequired: 'operation-type:set-basis-document-required',
  operationTypeDeactivate: 'operation-type:deactivate',
```

In `contracts.ts`, add the four new codes to `PublicError['code']`, add an `OperationTypeDto` mirror for the renderer, replace `AccountingApi['operations']`'s two policy methods with a new `AccountingApi['operationTypes']` group, and update `OperationSummaryDto`/`InventoryCardDto['operationHistory']` so each entry carries `operationTypeId`, `operationTypeName`, and `editedAt` instead of `kind`.

- [ ] **Step 5: Update `register-ipc.ts` and `accounting-api.ts`**

In `register-ipc.ts`, drop the two policy registrations and the `ManageOperationPolicies` import; add `operationTypes: Pick<ManageOperationTypes, 'list' | 'create' | 'rename' | 'setBasisDocumentRequired' | 'deactivate'>` to `IpcServices`, and register the five channels using the schemas from Step 3, each wrapped with `command(...)` except `operationTypeList`.

In `accounting-api.ts`, remove the two policy methods from `operationCapabilities` and add a frozen `operationTypes` group with the five methods.

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm exec vitest run tests/integration/ipc-handlers.test.ts && pnpm typecheck`
Expected: vitest PASS; `typecheck` still fails only in `src/features/inventory/ui/InventoryCardPage.tsx`

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(ipc): expose operation type configuration and milli-unit quantities"
```

---

### Task 8: Adapt the renderer and verify the whole core

**Files:**
- Modify: `src/features/inventory/ui/InventoryCardPage.tsx:14-20` (delete `inventoryOperationKindLabel`), `:79-82` (history rendering), `:60` (quantity rendering)
- Modify: `src/features/inventory/ui/InventoryPage.tsx:43` (quantity rendering)
- Create: `src/features/inventory/lib/formatQuantity.ts`
- Test: `tests/renderer/inventory-page.test.tsx`

**Interfaces:**
- Consumes: `operationTypeName`, `editedAt` on history entries (Task 7); `quantityScale` from `src/domain/quantity.ts` is **not** imported here — the renderer must not import from `domain`. The scale is restated locally.
- Produces: `function formatQuantity(quantityMilli: number, unit: string): string`

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/format-quantity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatQuantity } from '../../src/features/inventory/lib/formatQuantity';

describe('formatQuantity', () => {
  it('drops the fraction for whole units', () => {
    expect(formatQuantity(3000, 'шт')).toBe('3 шт');
  });

  it('keeps a meaningful fraction', () => {
    expect(formatQuantity(2500, 'кг')).toBe('2,5 кг');
  });

  it('keeps three decimal places when present', () => {
    expect(formatQuantity(1234, 'кг')).toBe('1,234 кг');
  });

  it('renders a zero balance', () => {
    expect(formatQuantity(0, 'шт')).toBe('0 шт');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run tests/renderer/format-quantity.test.ts`
Expected: FAIL — cannot resolve `formatQuantity`

- [ ] **Step 3: Create `src/features/inventory/lib/formatQuantity.ts`**

```ts
/**
 * Quantities cross the IPC boundary as integer thousandths. The scale is
 * restated here because the renderer must not import from the domain zone.
 */
const quantityScale = 1000;

const quantityFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

export function formatQuantity(quantityMilli: number, unit: string): string {
  const whole = Math.trunc(quantityMilli / quantityScale);
  const fraction = Math.abs(quantityMilli % quantityScale);
  const value = fraction === 0
    ? quantityFormat.format(whole)
    : quantityFormat.format(quantityMilli / quantityScale);
  return `${value} ${unit}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run tests/renderer/format-quantity.test.ts`
Expected: PASS — 4 tests

- [ ] **Step 5: Update the two inventory screens**

In `InventoryPage.tsx`, replace the quantity column render:

```tsx
    {
      title: 'Кількість',
      render: (_, inventory) =>
        formatQuantity(inventory.totalQuantityMilli, inventory.unit),
    },
```

In `InventoryCardPage.tsx`, delete the `inventoryOperationKindLabel` constant entirely, replace the quantity row:

```tsx
        {
          key: 'quantity',
          label: 'Загальна кількість',
          children: formatQuantity(inventory.totalQuantityMilli, inventory.unit),
        },
```

replace the holder distribution content with `formatQuantity(holder.quantityMilli, inventory.unit)`, and replace the history entry content:

```tsx
              content: `${operation.operationDate}: ${operation.operationTypeName}${
                operation.editedAt ? ' (редаговано)' : ''
              } — ${formatQuantity(operation.quantityMilli, inventory.unit)}`,
```

Add `import { formatQuantity } from '../lib/formatQuantity';` to both files.

- [ ] **Step 6: Update the renderer test fixtures**

In `tests/renderer/inventory-page.test.tsx`, rename every `totalQuantity` fixture field to `totalQuantityMilli` and multiply the values by 1000. Add one assertion that a fractional quantity renders correctly:

```tsx
expect(await screen.findByText('2,5 кг')).toBeTruthy();
```

- [ ] **Step 7: Run the full verification**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all three PASS with no errors

- [ ] **Step 8: Verify the projection equivalence by hand**

Run: `pnpm start`, create two inventory cards, post an incoming operation and a transfer, then trigger "перевірити цілісність даних" (the `data:rebuild-balances` channel) and confirm the reported balances are unchanged. This is the check that incremental updates and a full rebuild agree — the rule from `AGENTS.md`, "Journal and projection".

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat(renderer): render configurable operation type names and milli-unit quantities"
```

---

## Self-review notes

**Spec coverage for this plan's scope:**

| Spec section | Task |
|---|---|
| §3.2 three movement primitives | 1, 3, 4 |
| §4.1 inventory number unique always | 4 |
| §4.3 quantity with three decimals | 2, 4, 8 |
| §4.5 movement rules | 3 |
| §5.1 operation type constructor (data model, primitive lock, policy) | 4, 5 |
| §7.2 "редаговано" marker persisted | 4, 6 |

**Deliberately deferred, with the plan that will carry them:**

- Allowed document types per operation type, `causesMovement`, signatories, copies, registration fields, configuration snapshots → Plan 2 (documents and configuration).
- Enforcing `OPERATION_TYPE_PRIMITIVE_LOCKED` in a mutator: the error code and `hasPostedOperations` are defined in Task 5, but no mutator changes a primitive today, so nothing can violate it yet. The check is added in Plan 3 when the configuration UI gains the ability to edit a type.
- TanStack Router, decomposition of `InventoryPage`, form synchronisation rewrite, removal of `react-use` → Plan 3 (renderer).

**Known follow-up inside Task 6:** `sqlite-operation-journal.ts` and `sqlite-balance-store.ts` are edited by column rename only. If either turns out to contain a `kind`-based branch rather than a plain projection, stop and report it before continuing — that would be a business rule hiding in infrastructure.
