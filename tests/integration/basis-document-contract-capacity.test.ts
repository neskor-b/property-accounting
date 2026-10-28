import { describe, expect, it } from 'vitest';
import { operationTypesChannels } from '../../src/shared/operation-types/contract';
import {
  operationPostRequestSchema,
  operationUpdateRequestSchema,
} from '../../src/shared/operations/contract';
import { excelImportChannels } from '../../src/shared/excel-import/contract';

const mapping = Object.fromEntries(
  [
    'NOMENCLATURE_NUMBER',
    'INVENTORY_NUMBER',
    'NAME',
    'UNIT',
    'PRICE',
    'QUANTITY',
    'LOCATION',
    'PERSON',
    'BOOK',
    'SHEET',
    'CATEGORY',
    'SOURCE',
  ].map((field, index) => [field, { kind: 'COLUMN', column: index }]),
);

function requests(count: number) {
  const basisDocuments = Array.from({ length: count }, (_, index) => ({
    documentTypeId: `type-${index}`,
    required: true,
  }));
  const basisDocumentIds = basisDocuments.map((_, index) => `document-${index}`);
  const operation = {
    operationTypeId: 'operation-type',
    state: 'POSTED',
    operationDate: '2026-10-28',
    note: null,
    basisDocumentIds,
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory', quantityMilli: 1000, servedSince: null }],
  };
  const imported = {
    source: { filePath: '/tmp/bases.xlsx', sheet: 'Аркуш1', headerRow: 1 },
    mapping,
    parameters: {
      operationTypeId: 'operation-type',
      operationDate: '2026-10-28',
      basisDocumentIds,
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: 'write-off',
      writeOffBasisDocumentIds: basisDocumentIds,
    },
    decisions: { rows: [], references: [], enrichments: [] },
    overrides: [],
  };
  return { basisDocuments, operation, imported };
}

describe('basis capacity across configuration and posting contracts', () => {
  it('represents all 50 required types accepted by configuration in saves and imports', () => {
    const { basisDocuments, operation, imported } = requests(50);
    expect(
      operationTypesChannels.create.request.safeParse({
        name: 'Рух',
        primitive: 'INCOMING',
        basisDocuments,
      }).success,
    ).toBe(true);
    expect(
      operationTypesChannels.setBasisDocuments.request.safeParse({
        operationTypeId: 'operation-type',
        basisDocuments,
      }).success,
    ).toBe(true);
    expect(operationPostRequestSchema.safeParse(operation).success).toBe(true);
    expect(operationPostRequestSchema.safeParse({ ...operation, state: 'DRAFT' }).success).toBe(
      true,
    );
    expect(
      operationUpdateRequestSchema.safeParse({ id: 'operation', request: operation }).success,
    ).toBe(true);
    expect(excelImportChannels.preview.request.safeParse(imported).success).toBe(true);
    expect(excelImportChannels.commit.request.safeParse(imported).success).toBe(true);
  });

  it('rejects a 51st type or document consistently', () => {
    const { basisDocuments, operation, imported } = requests(51);
    expect(
      operationTypesChannels.create.request.safeParse({
        name: 'Рух',
        primitive: 'INCOMING',
        basisDocuments,
      }).success,
    ).toBe(false);
    expect(
      operationTypesChannels.setBasisDocuments.request.safeParse({
        operationTypeId: 'operation-type',
        basisDocuments,
      }).success,
    ).toBe(false);
    expect(operationPostRequestSchema.safeParse(operation).success).toBe(false);
    expect(
      operationUpdateRequestSchema.safeParse({ id: 'operation', request: operation }).success,
    ).toBe(false);
    expect(excelImportChannels.preview.request.safeParse(imported).success).toBe(false);
    expect(excelImportChannels.commit.request.safeParse(imported).success).toBe(false);
  });

  it.each(['preview', 'commit'] as const)(
    '%s rejects repeated ids in either import basis set',
    (channel) => {
      const { imported } = requests(2);
      for (const field of ['basisDocumentIds', 'writeOffBasisDocumentIds'] as const) {
        const request = {
          ...imported,
          parameters: { ...imported.parameters, [field]: ['document-0', 'document-0'] },
        };
        const parsed = excelImportChannels[channel].request.safeParse(request);
        expect(parsed.success).toBe(false);
        if (!parsed.success) {
          expect(parsed.error.issues).toEqual([
            expect.objectContaining({
              path: ['parameters', field],
              message: 'Документ повторюється',
            }),
          ]);
        }
      }
    },
  );
});

describe('alternative basis configuration contracts', () => {
  const group = { id: 'g', name: 'Підстава', documentTypeIds: ['a', 'b'] };
  const valid = { operationTypeId: 'type', basisDocuments: [], basisDocumentGroups: [group] };
  it('accepts groups and a total of fifty types across requirements', () => {
    expect(operationTypesChannels.setBasisDocuments.request.safeParse(valid).success).toBe(true);
    const basisDocuments = requests(48).basisDocuments;
    expect(
      operationTypesChannels.setBasisDocuments.request.safeParse({ ...valid, basisDocuments })
        .success,
    ).toBe(true);
    expect(
      operationTypesChannels.setBasisDocuments.request.safeParse({
        ...valid,
        basisDocuments: requests(49).basisDocuments,
      }).success,
    ).toBe(false);
  });
  it.each([
    { basisDocuments: [{ documentTypeId: 'a', required: true }] },
    { basisDocumentGroups: [group, { ...group, documentTypeIds: ['c', 'd'] }] },
    { basisDocumentGroups: [group, { ...group, id: 'other' }] },
    { basisDocumentGroups: [{ ...group, name: ' ' }] },
    { basisDocumentGroups: [{ ...group, documentTypeIds: [] }] },
    { basisDocumentGroups: [{ ...group, documentTypeIds: ['a'] }] },
    { basisDocumentGroups: [{ ...group, documentTypeIds: ['a', 'a'] }] },
    { basisDocumentGroups: [{ ...group, surprise: true }] },
  ])('rejects ambiguous or invalid configuration %j', (change) => {
    expect(
      operationTypesChannels.setBasisDocuments.request.safeParse({ ...valid, ...change }).success,
    ).toBe(false);
  });
});
