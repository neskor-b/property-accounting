import { Link } from '@tanstack/react-router';
import type {
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../../shared/data-quality/contract';

// Books, categories, registers and statuses have no page of their own: their records are edited
// in the settings tab of the catalog, found by name.
const settingsTabByReferenceKind = {
  ACCOUNTING_BOOK: 'books',
  INVENTORY_CATEGORY: 'categories',
  DOCUMENT_REGISTER: 'registers',
  STATUS: 'statuses',
} as const satisfies Record<UnusedReferenceKind, string>;

type DataQualityTargetLinkProps = { readonly target: DataQualityTargetDto };

/** One problem row: the record's name as a link to where the problem can be fixed. */
export function DataQualityTargetLink({ target }: DataQualityTargetLinkProps) {
  switch (target.kind) {
    case 'CARD':
      return (
        <Link to="/inventory/$inventoryId" params={{ inventoryId: target.inventoryItemId }}>
          {target.nomenclatureNumber} · {target.name}
        </Link>
      );
    case 'PERSON':
      return (
        <Link to="/settings/people/$personId" params={{ personId: target.personId }}>
          {target.name}
        </Link>
      );
    case 'LOCATION':
      return (
        <Link to="/settings/locations/$locationId" params={{ locationId: target.locationId }}>
          {target.name}
        </Link>
      );
    case 'REFERENCE':
      return (
        <Link
          to="/settings"
          search={{ tab: settingsTabByReferenceKind[target.referenceKind], query: target.name }}
        >
          {target.name}
        </Link>
      );
  }
}
