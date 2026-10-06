import { describe, expect, it } from 'vitest';
import {
  isMovementPrimitive,
  movementPrimitives,
} from '../../src/domain/movement';

describe('movementPrimitives', () => {
  it('contains exactly five primitives', () => {
    expect(movementPrimitives).toEqual([
      'INCOMING',
      'TRANSFER',
      'OUTGOING',
      'COMMISSION',
      'DECOMMISSION',
    ]);
  });

  it.each(['INCOMING', 'TRANSFER', 'OUTGOING', 'COMMISSION', 'DECOMMISSION'])(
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
