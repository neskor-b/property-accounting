import { describe, expect, it } from 'vitest';
import {
  autofillTargetsOf,
  checkGenerationSource,
  holderSidesOf,
  rankAutofillOperations,
  resolveOperationAutofill,
  type AutofillCoverage,
  type AutofillOperation,
  type AutofillTargets,
  type SavedAutofillChoices,
} from '../../src/domain/document-templates/operation-autofill';

const holder = (locationId: string, personId: string | null = 'p') => ({ locationId, personId });
const base = { lineIds: ['a'], hasDocumentDate: false };
const transfer: AutofillOperation = {
  ...base,
  primitive: 'TRANSFER',
  source: holder('l1'),
  destination: holder('l2'),
};
const outgoing: AutofillOperation = {
  ...base,
  primitive: 'OUTGOING',
  source: holder('l1'),
  destination: null,
};
const incoming: AutofillOperation = {
  ...base,
  primitive: 'INCOMING',
  source: null,
  destination: holder('l1'),
};
const emptyTargets: AutofillTargets = {
  roleIds: [],
  locationFields: [],
  dateFields: [],
  hasInventoryFields: false,
  lists: [],
};
const defaultTargets: AutofillTargets = {
  ...emptyTargets,
  roleIds: ['r1'],
  locationFields: ['Склад'],
};

function resolve(
  operation: AutofillOperation,
  saved: Partial<SavedAutofillChoices> = {},
  targets: Partial<AutofillTargets> = {},
) {
  return resolveOperationAutofill({
    targets: { ...defaultTargets, ...targets },
    operation,
    saved: {
      roleSides: saved.roleSides ?? new Map(),
      fieldSources: saved.fieldSources ?? new Map(),
    },
  });
}

describe('resolveOperationAutofill', () => {
  it('offers both sides of a transfer to a role and chooses neither', () => {
    expect(resolve(transfer).roles[0]).toEqual({
      roleId: 'r1',
      status: 'CHOOSE',
      options: ['SOURCE', 'DESTINATION'],
      chosen: null,
      fromSavedChoice: false,
    });
  });
  it('fills a role from the only side of an outgoing operation', () => {
    expect(resolve(outgoing).roles[0]).toMatchObject({ status: 'FILLED', chosen: 'SOURCE' });
  });
  it('gives a holder without a person to the location field but not to the role', () => {
    const result = resolve({ ...incoming, destination: { locationId: 'l1', personId: null } });
    expect(result.roles[0].status).toBe('MISSING');
    expect(result.locationFields[0]).toMatchObject({ status: 'FILLED', chosen: 'DESTINATION' });
  });
  it('applies a saved side the operation has', () => {
    expect(
      resolve(transfer, { roleSides: new Map([['r1', 'DESTINATION']]) }).roles[0],
    ).toMatchObject({ status: 'FILLED', chosen: 'DESTINATION', fromSavedChoice: true });
  });
  it('ignores a saved side the operation lacks', () => {
    expect(
      resolve(outgoing, { roleSides: new Map([['r1', 'DESTINATION']]) }).roles[0],
    ).toMatchObject({ status: 'FILLED', chosen: 'SOURCE', fromSavedChoice: false });
  });
  it('applies a saved source to a location field', () => {
    expect(
      resolve(transfer, { fieldSources: new Map([['Склад', 'SOURCE']]) }).locationFields[0],
    ).toMatchObject({ status: 'FILLED', chosen: 'SOURCE', fromSavedChoice: true });
  });
  it('ignores a saved choice whose value does not fit the field kind', () => {
    const result = resolve(
      { ...outgoing, hasDocumentDate: true },
      { fieldSources: new Map([['Дата', 'SOURCE']]) },
      { dateFields: ['Дата', 'Дата акта'] },
    );
    expect(result.dateFields[0]).toMatchObject({
      name: 'Дата',
      status: 'CHOOSE',
      chosen: null,
      fromSavedChoice: false,
    });
  });
  it('fills the only date field with the operation date even when the document has a date', () => {
    expect(
      resolve({ ...outgoing, hasDocumentDate: true }, {}, { dateFields: ['Дата'] }).dateFields[0],
    ).toMatchObject({
      status: 'FILLED',
      chosen: 'OPERATION_DATE',
      options: ['OPERATION_DATE'],
    });
  });
  it('offers both dates to each of several date fields', () => {
    const targets = { dateFields: ['Дата', 'Дата акта'] };
    const withDate = resolve({ ...outgoing, hasDocumentDate: true }, {}, targets).dateFields;
    expect(withDate).toHaveLength(2);
    for (const field of withDate) {
      expect(field).toMatchObject({
        status: 'CHOOSE',
        options: ['OPERATION_DATE', 'DOCUMENT_DATE'],
        chosen: null,
      });
    }
    const withoutDate = resolve(outgoing, {}, targets).dateFields;
    for (const field of withoutDate) {
      expect(field).toMatchObject({ status: 'FILLED', chosen: 'OPERATION_DATE' });
    }
  });
  it('fills inventory outside lists from a single line and asks to choose among several', () => {
    const targets = { hasInventoryFields: true };
    expect(resolve({ ...outgoing, lineIds: ['a'] }, {}, targets).inventory).toEqual({
      status: 'FILLED',
      options: ['a'],
      chosen: 'a',
      fromSavedChoice: false,
    });
    expect(resolve({ ...outgoing, lineIds: ['a', 'b'] }, {}, targets).inventory).toEqual({
      status: 'CHOOSE',
      options: ['a', 'b'],
      chosen: null,
      fromSavedChoice: false,
    });
    expect(resolve({ ...outgoing, lineIds: [] }, {}, targets).inventory).toMatchObject({
      status: 'MISSING',
      options: [],
      chosen: null,
    });
    expect(resolve(outgoing).inventory).toBeNull();
  });
  it('marks a list FILLED when the operation has lines and MISSING without', () => {
    const targets = { lists: ['Позиції'] };
    expect(resolve(outgoing, {}, targets).lists).toEqual([{ list: 'Позиції', status: 'FILLED' }]);
    expect(resolve({ ...outgoing, lineIds: [] }, {}, targets).lists).toEqual([
      { list: 'Позиції', status: 'MISSING' },
    ]);
  });
  it('uses one holder side for both state mechanisms', () => {
    expect(holderSidesOf.COMMISSION).toEqual(['SOURCE']);
    expect(holderSidesOf.DECOMMISSION).toEqual(['SOURCE']);
    expect(holderSidesOf.INCOMING).toEqual(['DESTINATION']);
    expect(holderSidesOf.TRANSFER).toEqual(['SOURCE', 'DESTINATION']);
    expect(holderSidesOf.OUTGOING).toEqual(['SOURCE']);
  });
  it('counts coverage over every target', () => {
    const fullTargets = {
      roleIds: ['r1', 'r2'],
      locationFields: ['Склад'],
      dateFields: ['Дата'],
      lists: ['Позиції'],
    };
    expect(resolve(transfer, {}, fullTargets).coverage).toEqual({ filled: 2, choose: 3, total: 5 });
  });
  it('counts inventory outside lists as one target and a missing target in the total only', () => {
    const result = resolve(
      { ...outgoing, lineIds: [] },
      {},
      { hasInventoryFields: true, lists: ['Позиції'] },
    );
    expect(result.coverage).toEqual({ filled: 2, choose: 0, total: 4 });
  });
});

describe('autofillTargetsOf', () => {
  it('takes roles, location and date fields outside lists and lists with operation-line columns', () => {
    expect(
      autofillTargetsOf({
        form: {
          fields: ['Здав ПІБ', 'Склад', 'Дата', 'Номер'],
          lists: [
            { name: 'Позиції', columns: ['Назва', 'Кількість'] },
            { name: 'Комісія', columns: ['ПІБ'] },
          ],
        },
        fieldKinds: [
          { list: null, name: 'Здав ПІБ', kind: 'RESPONSIBLE_PERSON' },
          { list: null, name: 'Склад', kind: 'LOCATION' },
          { list: null, name: 'Дата', kind: 'DATE' },
          { list: 'Позиції', name: 'Назва', kind: 'INVENTORY_NAME' },
          { list: 'Позиції', name: 'Кількість', kind: 'OPERATION_QUANTITY' },
          { list: 'Комісія', name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' },
        ],
        roles: [
          { id: 'r1', list: null, name: 'Здав' },
          { id: 'r2', list: 'Комісія', name: 'Член' },
        ],
      }),
    ).toEqual({
      roleIds: ['r1'],
      locationFields: ['Склад'],
      dateFields: ['Дата'],
      hasInventoryFields: false,
      lists: ['Позиції'],
    });
  });
  it('detects inventory fields outside lists and ignores location fields inside lists', () => {
    const targets = autofillTargetsOf({
      form: { fields: ['Номер картки'], lists: [{ name: 'Рядки', columns: ['Склад'] }] },
      fieldKinds: [
        { list: null, name: 'Номер картки', kind: 'INVENTORY_NOMENCLATURE_NUMBER' },
        { list: 'Рядки', name: 'Склад', kind: 'LOCATION' },
      ],
      roles: [],
    });
    expect(targets).toEqual({
      roleIds: [],
      locationFields: [],
      dateFields: [],
      hasInventoryFields: true,
      lists: [],
    });
  });

  it('counts the share service fields as inventory fields outside and inside a list', () => {
    const targets = autofillTargetsOf({
      form: {
        fields: ['Початок'],
        lists: [{ name: 'Рядки', columns: ['Термін'] }],
      },
      fieldKinds: [
        { list: null, name: 'Початок', kind: 'INVENTORY_SERVICE_START' },
        { list: 'Рядки', name: 'Термін', kind: 'INVENTORY_SERVICE_TERM' },
      ],
      roles: [],
    });
    expect(targets).toEqual({
      roleIds: [],
      locationFields: [],
      dateFields: [],
      hasInventoryFields: true,
      lists: ['Рядки'],
    });
  });
});

describe('rankAutofillOperations', () => {
  const cov = (filled: number, choose: number): AutofillCoverage => ({
    filled,
    choose,
    total: 9,
  });
  const op = (
    id: string,
    operationDate: string,
    createdAt: string,
    coverage: AutofillCoverage,
  ) => ({ id, operationDate, createdAt, coverage });

  it('ranks by newest operation date and then creation regardless of coverage', () => {
    const operations = [
      op('old-full', '2026-01-01', '2026-01-01T10', cov(3, 2)),
      op('new-low', '2026-05-01', '2026-05-01T10', cov(1, 0)),
      op('same-date-late', '2026-03-01', '2026-03-01T12', cov(2, 0)),
      op('same-date-early', '2026-03-01', '2026-03-01T09', cov(1, 1)),
      op('later-date', '2026-04-01', '2026-04-01T08', cov(2, 0)),
    ];
    expect(rankAutofillOperations(operations).map((o) => o.id)).toEqual([
      'new-low',
      'later-date',
      'same-date-late',
      'same-date-early',
      'old-full',
    ]);
  });
  it('keeps equal timestamps stable and the input intact', () => {
    const operations = [
      op('a', '2026-01-01', '1', cov(1, 0)),
      op('b', '2026-01-01', '1', cov(2, 0)),
    ];
    expect(rankAutofillOperations(operations).map((o) => o.id)).toEqual(['a', 'b']);
    expect(operations.map((o) => o.id)).toEqual(['a', 'b']);
  });
});

describe('checkGenerationSource', () => {
  const targets: AutofillTargets = {
    ...emptyTargets,
    roleIds: ['r1'],
    locationFields: ['Склад'],
    dateFields: ['Дата'],
  };
  it('accepts a generation source only for targets of the template', () => {
    expect(
      checkGenerationSource({
        targets,
        source: {
          operationId: 'o',
          roleSides: [{ roleId: 'other', side: 'SOURCE' }],
          fieldSources: [],
        },
      }),
    ).toBe(false);
    expect(
      checkGenerationSource({
        targets,
        source: {
          operationId: 'o',
          roleSides: [],
          fieldSources: [{ field: 'Дата', source: 'SOURCE' }],
        },
      }),
    ).toBe(false);
    expect(
      checkGenerationSource({
        targets,
        source: {
          operationId: 'o',
          roleSides: [{ roleId: 'r1', side: 'SOURCE' }],
          fieldSources: [{ field: 'Склад', source: 'DESTINATION' }],
        },
      }),
    ).toBe(true);
  });
  it('rejects an unknown field and accepts a date source for a date field', () => {
    const source = (field: string, value: 'DOCUMENT_DATE') => ({
      operationId: 'o',
      roleSides: [],
      fieldSources: [{ field, source: value }],
    });
    expect(checkGenerationSource({ targets, source: source('Невідоме', 'DOCUMENT_DATE') })).toBe(
      false,
    );
    expect(checkGenerationSource({ targets, source: source('Дата', 'DOCUMENT_DATE') })).toBe(true);
  });
});
