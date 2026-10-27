import { describe, expect, it } from 'vitest';
import {
  excelImportChannels,
  importFieldTitles,
  maxImportRows,
} from '../../src/shared/excel-import/contract';

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };

const mapping = {
  NOMENCLATURE_NUMBER: column(0),
  INVENTORY_NUMBER: none,
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
  SOURCE: none,
};
const source = { filePath: '/tmp/a.xlsx', sheet: 'Аркуш1', headerRow: 1 };
const parameters = {
  operationTypeId: 'type-1',
  operationDate: '2026-10-15',
  basisDocumentId: null,
  existingCardPolicy: 'SKIP' as const,
  writeOffOperationTypeId: null,
  writeOffBasisDocumentId: null,
};
const importRequest = {
  source,
  mapping,
  parameters,
  decisions: { rows: [], references: [], enrichments: [] },
  overrides: [],
};

describe('excelImport channels', () => {
  it('accepts a file dialog request and a re-read request', () => {
    const { request } = excelImportChannels.inspect;
    expect(request.safeParse({ filePath: null, sheet: null, headerRow: null }).success).toBe(true);
    expect(request.safeParse({ filePath: '/a.xlsx', sheet: 'А', headerRow: 3 }).success).toBe(true);
  });

  it('accepts a reconciliation that maps only a quantity and a name', () => {
    const reconcile = {
      source,
      mapping: { ...mapping, NOMENCLATURE_NUMBER: none, UNIT: none, PRICE: none, LOCATION: none },
    };
    expect(excelImportChannels.reconcile.request.safeParse(reconcile).success).toBe(true);
  });

  it('accepts a reconciliation that names cards by the inventory number alone', () => {
    const reconcile = {
      source,
      mapping: {
        ...mapping,
        NOMENCLATURE_NUMBER: none,
        INVENTORY_NUMBER: column(5),
        NAME: none,
        UNIT: none,
        PRICE: none,
        LOCATION: none,
      },
    };
    expect(excelImportChannels.reconcile.request.safeParse(reconcile).success).toBe(true);
  });

  it('requires the inventory number in every mapping and titles it on screen', () => {
    const withoutInventory: Partial<typeof mapping> = { ...mapping };
    delete withoutInventory.INVENTORY_NUMBER;
    expect(
      excelImportChannels.preview.request.safeParse({ ...importRequest, mapping: withoutInventory })
        .success,
    ).toBe(false);
    expect(importFieldTitles.INVENTORY_NUMBER).toBe('Інвентарний номер');
  });

  it('accepts an override of the inventory number', () => {
    const request = {
      ...importRequest,
      overrides: [{ row: 2, field: 'INVENTORY_NUMBER', value: '000125' }],
    };
    expect(excelImportChannels.preview.request.safeParse(request).success).toBe(true);
  });

  it('accepts a complete import request on preview and commit', () => {
    expect(excelImportChannels.preview.request.safeParse(importRequest).success).toBe(true);
    expect(excelImportChannels.commit.request.safeParse(importRequest).success).toBe(true);
  });

  it('rejects unknown keys', () => {
    expect(
      excelImportChannels.preview.request.safeParse({ ...importRequest, extra: 1 }).success,
    ).toBe(false);
    expect(
      excelImportChannels.inspect.request.safeParse({
        filePath: null,
        sheet: null,
        headerRow: null,
        extra: 1,
      }).success,
    ).toBe(false);
  });

  it('rejects a mapping that lacks what the tool needs', () => {
    const withoutQuantity = { ...importRequest, mapping: { ...mapping, QUANTITY: none } };
    expect(excelImportChannels.commit.request.safeParse(withoutQuantity).success).toBe(false);
    const noIdentity = {
      source,
      mapping: { ...mapping, NOMENCLATURE_NUMBER: none, NAME: none },
    };
    expect(excelImportChannels.reconcile.request.safeParse(noIdentity).success).toBe(false);
  });

  it('accepts one fixed source for the whole file', () => {
    const fixedSource = {
      ...importRequest,
      mapping: {
        ...mapping,
        SOURCE: { kind: 'FIXED' as const, value: 'Гуманітарна допомога' },
      },
    };
    expect(excelImportChannels.preview.request.safeParse(fixedSource).success).toBe(true);
    const fixedCategory = {
      ...importRequest,
      mapping: { ...mapping, CATEGORY: { kind: 'FIXED' as const, value: 'Меблі' } },
    };
    expect(excelImportChannels.preview.request.safeParse(fixedCategory).success).toBe(false);
  });

  it('allows one fixed value only for the place and the person', () => {
    const fixedName = {
      ...importRequest,
      mapping: { ...mapping, NAME: { kind: 'FIXED' as const, value: 'X' } },
    };
    expect(excelImportChannels.preview.request.safeParse(fixedName).success).toBe(false);
  });

  it('rejects a heading row beyond the limit, a bad date and an unknown policy', () => {
    const farHeader = { ...importRequest, source: { ...source, headerRow: 16 } };
    const badDate = {
      ...importRequest,
      parameters: { ...parameters, operationDate: '2026-02-30' },
    };
    const badPolicy = {
      ...importRequest,
      parameters: { ...parameters, existingCardPolicy: 'ADD_QUANTITY' },
    };
    for (const request of [farHeader, badDate, badPolicy]) {
      expect(excelImportChannels.preview.request.safeParse(request).success).toBe(false);
    }
  });

  it('rejects a USE_CARD decision without a number', () => {
    const decision = { row: 2, problem: 'AMBIGUOUS_CARD', action: { kind: 'USE_CARD' } };
    const request = {
      ...importRequest,
      decisions: { rows: [decision], references: [], enrichments: [] },
    };
    expect(excelImportChannels.preview.request.safeParse(request).success).toBe(false);
  });

  describe('card enrichment decisions', () => {
    const fingerprint = '0123456789abcdef';
    const withEnrichments = (enrichments: unknown) => ({
      ...importRequest,
      decisions: { rows: [], references: [], enrichments },
    });
    const parses = (enrichments: unknown) =>
      excelImportChannels.commit.request.safeParse(withEnrichments(enrichments)).success;

    it('accepts an ADD and a SKIP with their reviewed fingerprints', () => {
      expect(
        parses([
          { cardId: 'c1', action: 'ADD', fingerprint },
          { cardId: 'c2', action: 'SKIP', fingerprint },
        ]),
      ).toBe(true);
    });

    it('requires the list of enrichment decisions', () => {
      const request = { ...importRequest, decisions: { rows: [], references: [] } };
      expect(excelImportChannels.preview.request.safeParse(request).success).toBe(false);
    });

    it('rejects a forged action, an extra key and a missing fingerprint', () => {
      expect(parses([{ cardId: 'c1', action: 'REPLACE', fingerprint }])).toBe(false);
      expect(parses([{ cardId: 'c1', action: 'ADD', fingerprint, sheet: '4' }])).toBe(false);
      expect(parses([{ cardId: 'c1', action: 'ADD' }])).toBe(false);
      expect(parses([{ cardId: '', action: 'ADD', fingerprint }])).toBe(false);
    });

    it('rejects a fingerprint that is not a signature the review hands out', () => {
      expect(parses([{ cardId: 'c1', action: 'ADD', fingerprint: 'stale' }])).toBe(false);
      expect(parses([{ cardId: 'c1', action: 'ADD', fingerprint: '0123456789ABCDEF' }])).toBe(
        false,
      );
    });

    it('rejects two decisions about one card', () => {
      expect(
        parses([
          { cardId: 'c1', action: 'ADD', fingerprint },
          { cardId: 'c1', action: 'SKIP', fingerprint },
        ]),
      ).toBe(false);
    });

    it('allows one decision per row at most', () => {
      const decisions = (count: number) =>
        Array.from({ length: count }, (_, index) => ({
          cardId: `c${index}`,
          action: 'SKIP',
          fingerprint,
        }));
      expect(parses(decisions(maxImportRows))).toBe(true);
      expect(parses(decisions(maxImportRows + 1))).toBe(false);
    });
  });

  it('names its channels under one prefix', () => {
    expect(Object.values(excelImportChannels).map((channel) => channel.name)).toEqual([
      'accounting:excel-import:inspect',
      'accounting:excel-import:reconcile',
      'accounting:excel-import:preview',
      'accounting:excel-import:commit',
    ]);
  });
});
