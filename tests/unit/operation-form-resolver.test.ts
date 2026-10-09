import { describe, expect, it } from 'vitest';
import type { ResolverOptions } from 'react-hook-form';
import type { OperationTypeDto } from '../../src/shared/operation-types/contract';
import { operationFormResolver } from '../../src/features/operations/model/operation-form-resolver';
import {
  emptyOperationForm,
  type OperationFormInput,
} from '../../src/features/operations/model/operation-form-schema';

const types = [
  { id: 'transfer', primitive: 'TRANSFER' },
  { id: 'outgoing', primitive: 'OUTGOING' },
] as unknown as readonly OperationTypeDto[];

const options = {
  fields: {},
  shouldUseNativeValidation: false,
} as ResolverOptions<OperationFormInput>;
const scopeMessage = 'Виберіть тип операції для цієї дії';

describe('operationFormResolver', () => {
  it('refuses a type outside the creation scope', async () => {
    const resolve = operationFormResolver({ types, scope: 'TRANSFER', currentType: null });
    const result = await resolve(emptyOperationForm('2026-10-07', 'outgoing'), undefined, options);
    expect(result.values).toEqual({});
    expect(result.errors.operationTypeId?.message).toBe(scopeMessage);
  });

  it('validates any type when there is no scope', async () => {
    const resolve = operationFormResolver({ types, scope: null, currentType: null });
    const result = await resolve(emptyOperationForm('2026-10-07', 'outgoing'), undefined, options);
    expect(result.errors.operationTypeId?.message).not.toBe(scopeMessage);
  });

  it('leaves an unchosen type to the schema', async () => {
    const resolve = operationFormResolver({ types, scope: 'TRANSFER', currentType: null });
    const result = await resolve(emptyOperationForm('2026-10-07'), undefined, options);
    expect(result.errors.operationTypeId?.message).not.toBe(scopeMessage);
  });
});
