import { describe, expect, it } from 'vitest';
import {
  resolveCardEnrichments,
  type CardEnrichmentInput,
  type EnrichmentOffer,
  type OfferedValue,
} from '../../src/domain/excel-import/card-enrichment';
import type {
  CardEnrichmentDecision,
  EnrichableField,
} from '../../src/domain/excel-import/import-problems';
import type { RegistryCard } from '../../src/domain/excel-import/statement-matching';

function card(id: string, overrides: Partial<RegistryCard> = {}): RegistryCard {
  return {
    id,
    nomenclatureNumber: `NOM-${id}`,
    inventoryNumber: null,
    name: 'Шолом',
    unit: 'шт.',
    unitPriceMinor: 10000,
    isActive: true,
    origin: 'REGISTRY',
    firstRow: null,
    sheet: null,
    bookId: null,
    categoryId: null,
    sourceId: null,
    ...overrides,
  };
}

const text = (value: string): OfferedValue => ({ kind: 'TEXT', text: value });
const existing = (name: string, id: string): OfferedValue => ({
  kind: 'REFERENCE',
  name,
  target: { kind: 'EXISTING', id },
  title: name,
});
const pending = (name: string): OfferedValue => ({
  kind: 'REFERENCE',
  name,
  target: { kind: 'PENDING', key: `new:${name.toLowerCase()}` },
  title: name,
});

const offer = (
  cardId: string,
  row: number,
  field: EnrichableField,
  value: OfferedValue,
): EnrichmentOffer => ({ cardId, row, field, value });

function resolve(input: Partial<CardEnrichmentInput> & Pick<CardEnrichmentInput, 'offers'>) {
  return resolveCardEnrichments({
    cards: input.cards ?? [card('c1'), card('c2')],
    offers: input.offers,
    plannedInventoryNumbers: input.plannedInventoryNumbers ?? [],
    decisions: input.decisions ?? [],
  });
}

describe('resolveCardEnrichments — what is proposed', () => {
  it('fills every empty enrichable field of a card in one package', () => {
    const result = resolve({
      offers: [
        offer('c1', 2, 'INVENTORY_NUMBER', text('INV-7')),
        offer('c1', 2, 'BOOK', existing('Книга 1', 'b-1')),
        offer('c1', 2, 'SHEET', text('12')),
        offer('c1', 2, 'CATEGORY', existing('Меблі', 'cat-1')),
        offer('c1', 2, 'SOURCE', pending('Нове джерело')),
      ],
    });

    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({
      cardId: 'c1',
      nomenclatureNumber: 'NOM-c1',
      inventoryNumber: null,
      name: 'Шолом',
      changes: [
        { field: 'INVENTORY_NUMBER', from: null, to: 'INV-7', sourceRows: [2] },
        { field: 'BOOK', from: null, to: 'Книга 1', sourceRows: [2] },
        { field: 'SHEET', from: null, to: '12', sourceRows: [2] },
        { field: 'CATEGORY', from: null, to: 'Меблі', sourceRows: [2] },
        { field: 'SOURCE', from: null, to: 'Нове джерело', sourceRows: [2] },
      ],
      conflicts: [],
      effective: 'ADD',
      decided: false,
    });
    expect(result.proposals[0]?.fingerprint).toMatch(/^[0-9a-f]{16}$/u);
    expect(result.planned).toEqual([
      {
        cardId: 'c1',
        inventoryNumber: 'INV-7',
        sheet: '12',
        book: { kind: 'EXISTING', id: 'b-1' },
        category: { kind: 'EXISTING', id: 'cat-1' },
        source: { kind: 'PENDING', key: 'new:нове джерело' },
      },
    ]);
    expect(result.rejected).toEqual([]);
  });

  it('never changes a filled field', () => {
    const filled = card('c1', {
      inventoryNumber: 'INV-1',
      sheet: '3',
      bookId: 'b-1',
      categoryId: 'cat-1',
      sourceId: 'src-1',
    });
    const result = resolve({
      cards: [filled],
      offers: [
        offer('c1', 2, 'INVENTORY_NUMBER', text('INV-2')),
        offer('c1', 2, 'BOOK', existing('Книга 2', 'b-2')),
        offer('c1', 2, 'SHEET', text('4')),
        offer('c1', 2, 'CATEGORY', existing('Інше', 'cat-2')),
        offer('c1', 2, 'SOURCE', existing('Закупівля', 'src-2')),
      ],
    });

    expect(result.proposals).toEqual([]);
    expect(result.planned).toEqual([]);
  });

  it('proposes only the empty fields of a partly filled card', () => {
    const result = resolve({
      cards: [card('c1', { bookId: 'b-1' })],
      offers: [
        offer('c1', 2, 'BOOK', existing('Книга 2', 'b-2')),
        offer('c1', 2, 'SHEET', text('4')),
      ],
    });

    expect(result.proposals[0]?.changes).toEqual([
      { field: 'SHEET', from: null, to: '4', sourceRows: [2] },
    ]);
    expect(result.planned[0]).toMatchObject({ book: null, sheet: '4' });
  });

  it('gathers the rows of several holders of one card into one package', () => {
    const result = resolve({
      offers: [
        offer('c1', 2, 'SHEET', text('4')),
        offer('c1', 5, 'SHEET', text('4')),
        offer('c1', 3, 'SHEET', text('4')),
      ],
    });

    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]?.changes).toEqual([
      { field: 'SHEET', from: null, to: '4', sourceRows: [2, 3, 5] },
    ]);
    expect(result.planned).toHaveLength(1);
  });

  it('treats the same reference name in another case as the same value', () => {
    const result = resolve({
      offers: [
        offer('c1', 2, 'BOOK', pending('Нова книга')),
        offer('c1', 3, 'BOOK', pending('НОВА КНИГА')),
      ],
    });

    expect(result.proposals[0]?.conflicts).toEqual([]);
    expect(result.proposals[0]?.changes).toEqual([
      { field: 'BOOK', from: null, to: 'Нова книга', sourceRows: [2, 3] },
    ]);
  });

  it('orders packages by their first row', () => {
    const result = resolve({
      offers: [offer('c2', 2, 'SHEET', text('1')), offer('c1', 3, 'SHEET', text('1'))],
    });

    expect(result.proposals.map((proposal) => proposal.cardId)).toEqual(['c2', 'c1']);
  });
});

describe('resolveCardEnrichments — conflicts', () => {
  it('reports different values for one field whatever the order of rows', () => {
    const forward = resolve({
      offers: [
        offer('c1', 2, 'SHEET', text('4')),
        offer('c1', 3, 'SHEET', text('5')),
        offer('c1', 3, 'BOOK', existing('Книга 1', 'b-1')),
      ],
    });
    const backward = resolve({
      offers: [
        offer('c1', 3, 'BOOK', existing('Книга 1', 'b-1')),
        offer('c1', 3, 'SHEET', text('5')),
        offer('c1', 2, 'SHEET', text('4')),
      ],
    });

    expect(forward.proposals[0]).toMatchObject({
      changes: [{ field: 'BOOK', from: null, to: 'Книга 1', sourceRows: [3] }],
      conflicts: [
        {
          kind: 'DIFFERENT_VALUES',
          field: 'SHEET',
          values: [
            { value: '4', rows: [2] },
            { value: '5', rows: [3] },
          ],
        },
      ],
      effective: 'SKIP',
    });
    expect(backward.proposals).toEqual(forward.proposals);
    expect(forward.planned).toEqual([]);
  });

  it('refuses a new inventory number two cards of the registry would take', () => {
    const result = resolve({
      offers: [
        offer('c1', 2, 'INVENTORY_NUMBER', text('INV-9')),
        offer('c2', 3, 'INVENTORY_NUMBER', text('INV-9')),
      ],
    });

    expect(result.proposals.map((proposal) => proposal.conflicts)).toEqual([
      [{ kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: 'INV-9', holders: ['NOM-c2'] }],
      [{ kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: 'INV-9', holders: ['NOM-c1'] }],
    ]);
    expect(result.planned).toEqual([]);
  });

  it('refuses an inventory number an archived card already has', () => {
    const archived = card('c9', { inventoryNumber: 'INV-9', isActive: false });
    const result = resolve({
      cards: [card('c1'), archived],
      offers: [offer('c1', 2, 'INVENTORY_NUMBER', text('INV-9'))],
    });

    expect(result.proposals[0]?.conflicts).toEqual([
      { kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: 'INV-9', holders: ['NOM-c9'] },
    ]);
    expect(result.proposals[0]?.effective).toBe('SKIP');
  });

  it('refuses an inventory number a card created by the same file takes', () => {
    const result = resolve({
      offers: [offer('c1', 2, 'INVENTORY_NUMBER', text('INV-9'))],
      plannedInventoryNumbers: [{ inventoryNumber: 'INV-9', label: 'Рядок 4' }],
    });

    expect(result.proposals[0]?.conflicts).toEqual([
      { kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: 'INV-9', holders: ['Рядок 4'] },
    ]);
  });

  it('refuses a name that only a deactivated record has', () => {
    const result = resolve({
      offers: [offer('c1', 2, 'CATEGORY', { kind: 'INACTIVE_REFERENCE', name: 'Старе' })],
    });

    expect(result.proposals[0]).toMatchObject({
      changes: [],
      conflicts: [{ kind: 'INACTIVE_REFERENCE', field: 'CATEGORY', name: 'Старе', rows: [2] }],
      effective: 'SKIP',
    });
  });
});

describe('resolveCardEnrichments — decisions', () => {
  const offers = [offer('c1', 2, 'SHEET', text('4')), offer('c2', 3, 'SHEET', text('7'))];
  const fingerprints = (): ReadonlyMap<string, string> =>
    new Map(
      resolve({ offers }).proposals.map((proposal) => [proposal.cardId, proposal.fingerprint]),
    );
  const decision = (
    cardId: string,
    action: CardEnrichmentDecision['action'],
    fingerprint = fingerprints().get(cardId) ?? '',
  ): CardEnrichmentDecision => ({ cardId, action, fingerprint });

  it('adds a conflict-free package by default and marks it undecided', () => {
    const result = resolve({ offers });
    expect(result.proposals.map((proposal) => [proposal.effective, proposal.decided])).toEqual([
      ['ADD', false],
      ['ADD', false],
    ]);
    expect(result.planned.map((planned) => planned.cardId)).toEqual(['c1', 'c2']);
  });

  it('follows an individual decision with the reviewed fingerprint', () => {
    const result = resolve({ offers, decisions: [decision('c1', 'SKIP'), decision('c2', 'ADD')] });

    expect(result.proposals.map((proposal) => [proposal.effective, proposal.decided])).toEqual([
      ['SKIP', true],
      ['ADD', true],
    ]);
    expect(result.planned.map((planned) => planned.cardId)).toEqual(['c2']);
    expect(result.rejected).toEqual([]);
  });

  it('keeps the fingerprint whatever the order of rows', () => {
    const reversed = resolve({ offers: [...offers].reverse() });
    expect(new Map(reversed.proposals.map((p) => [p.cardId, p.fingerprint]))).toEqual(
      fingerprints(),
    );
  });

  it('changes the fingerprint when the value or its rows change', () => {
    const before = fingerprints().get('c1');
    const otherValue = resolve({ offers: [offer('c1', 2, 'SHEET', text('5'))] });
    const otherRows = resolve({
      offers: [offer('c1', 2, 'SHEET', text('4')), offer('c1', 9, 'SHEET', text('4'))],
    });
    expect(otherValue.proposals[0]?.fingerprint).not.toBe(before);
    expect(otherRows.proposals[0]?.fingerprint).not.toBe(before);
  });

  it('rejects a stale fingerprint and keeps the default', () => {
    const result = resolve({ offers, decisions: [decision('c1', 'SKIP', '0000000000000000')] });
    expect(result.rejected).toEqual(['c1']);
    expect(result.proposals[0]).toMatchObject({ effective: 'ADD', decided: false });
  });

  it('rejects a decision about a card without a package', () => {
    const result = resolve({ offers, decisions: [decision('c3', 'ADD', '0000000000000000')] });
    expect(result.rejected).toEqual(['c3']);
  });

  it('rejects every decision about a card decided twice', () => {
    const result = resolve({ offers, decisions: [decision('c1', 'SKIP'), decision('c1', 'ADD')] });
    expect(result.rejected).toEqual(['c1']);
    expect(result.proposals[0]).toMatchObject({ effective: 'ADD', decided: false });
  });

  it('never adds a package with a conflict, even when asked', () => {
    const conflicting = [offer('c1', 2, 'SHEET', text('4')), offer('c1', 3, 'SHEET', text('5'))];
    const fingerprint = resolve({ offers: conflicting }).proposals[0]?.fingerprint ?? '';

    const added = resolve({
      offers: conflicting,
      decisions: [{ cardId: 'c1', action: 'ADD', fingerprint }],
    });
    expect(added.rejected).toEqual(['c1']);
    expect(added.proposals[0]).toMatchObject({ effective: 'SKIP', decided: false });
    expect(added.planned).toEqual([]);

    const skipped = resolve({
      offers: conflicting,
      decisions: [{ cardId: 'c1', action: 'SKIP', fingerprint }],
    });
    expect(skipped.rejected).toEqual([]);
    expect(skipped.proposals[0]).toMatchObject({ effective: 'SKIP', decided: true });
  });
});
