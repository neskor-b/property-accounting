import { z } from 'zod';
import { defineChannel } from '../ipc/channel';

/** The closed set of checks, in the order the screen lists them. */
export type DataQualityGroupCode =
  | 'CARD_WITHOUT_INVENTORY_NUMBER'
  | 'CARD_WITHOUT_NOMENCLATURE_NUMBER'
  | 'CARD_WITHOUT_ACCOUNTING_BOOK'
  | 'CARD_WITHOUT_CATEGORY'
  | 'CARD_WITHOUT_SOURCE'
  | 'CARD_WITHOUT_PRICE'
  | 'SIMILAR_CARD_NAMES'
  | 'PERSON_WITHOUT_BALANCE'
  | 'UNUSED_REFERENCE';

/** The reference catalogs that have no page of their own: their records are edited in settings. */
export type UnusedReferenceKind =
  'ACCOUNTING_BOOK' | 'INVENTORY_CATEGORY' | 'DOCUMENT_REGISTER' | 'STATUS';

export type DataQualityCardDto = {
  readonly kind: 'CARD';
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly name: string;
};

/** What a problem row points at; the renderer turns each kind into exactly one link. */
export type DataQualityTargetDto =
  | DataQualityCardDto
  | { readonly kind: 'PERSON'; readonly personId: string; readonly name: string }
  | { readonly kind: 'LOCATION'; readonly locationId: string; readonly name: string }
  | {
      readonly kind: 'REFERENCE';
      readonly referenceKind: UnusedReferenceKind;
      readonly name: string;
    };

/** `clusters` — each cluster is the cards one normalized name groups; `items` — one row each. */
export type DataQualityGroupDto =
  | {
      readonly code: 'SIMILAR_CARD_NAMES';
      readonly clusters: readonly (readonly DataQualityCardDto[])[];
    }
  | {
      readonly code: Exclude<DataQualityGroupCode, 'SIMILAR_CARD_NAMES'>;
      readonly items: readonly DataQualityTargetDto[];
    };

/** Always one group per check, in `DataQualityGroupCode` order; a clean check has no rows. */
export type DataQualityReportDto = {
  readonly checkedAt: string;
  readonly groups: readonly DataQualityGroupDto[];
};

/** The `dataQuality` namespace of `AccountingApi`. */
export const dataQualityChannels = {
  report: defineChannel<DataQualityReportDto>()({
    name: 'accounting:data-quality:report',
    request: z.undefined(),
  }),
} as const;
