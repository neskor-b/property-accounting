import type { PersonLocationFailure } from '../../domain/locations/location-assignments';
import type { ReferenceNameFailure } from '../../domain/reference-name';
import type { PersonAttributeRuleFailure } from '../../domain/responsible-people/responsible-people';
import type { StorageFailure } from '../storage-failure';

/** Every typed failure a person-requisite command can return. */
export type PersonAttributeFailure =
  | PersonAttributeRuleFailure
  | { code: 'PERSON_ATTRIBUTE_IN_USE'; message: string }
  | StorageFailure;

/** Every typed failure a responsible-person command can return. */
export type ResponsiblePeopleFailure =
  | PersonAttributeRuleFailure
  | PersonLocationFailure
  | ReferenceNameFailure
  | {
      code: 'CATALOG_RECORD_NOT_FOUND';
      message: string;
      recordType: 'RESPONSIBLE_PERSON';
      recordId: string;
    }
  | StorageFailure;
