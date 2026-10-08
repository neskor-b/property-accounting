import type {
  LocationPeopleFailure,
  PersonLocationFailure,
} from '../../domain/locations/location-assignments';
import type { ReferenceNameFailure } from '../../domain/reference-name';
import type { StorageFailure } from '../storage-failure';

/** Every typed failure a `locations` command can return. */
export type LocationsFailure =
  ReferenceNameFailure | PersonLocationFailure | LocationPeopleFailure | StorageFailure;
