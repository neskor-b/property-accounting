import { err, ok, type Result } from '../result';

/** A person's storage locations and a location's people are the two sides of one set of pairs (decision 56). */
export type PersonLocationFailure =
  | { code: 'PERSON_LOCATION_NOT_FOUND'; message: 'Місце зберігання не знайдено' }
  | { code: 'PERSON_LOCATION_INACTIVE'; message: 'Місце зберігання деактивовано' };

export type LocationPeopleFailure =
  | { code: 'PERSON_INACTIVE'; message: 'Особу деактивовано' }
  | {
      code: 'CATALOG_RECORD_NOT_FOUND';
      message: 'Відповідальну особу не знайдено';
      recordType: 'RESPONSIBLE_PERSON';
      recordId: string;
    };

type AssignableState = { id: string; isActive: boolean };

const locationNotFound: PersonLocationFailure = {
  code: 'PERSON_LOCATION_NOT_FOUND',
  message: 'Місце зберігання не знайдено',
};
const locationInactive: PersonLocationFailure = {
  code: 'PERSON_LOCATION_INACTIVE',
  message: 'Місце зберігання деактивовано',
};

/**
 * The request is the desired set. An entity deactivated since it was assigned stays valid, so it never
 * blocks other edits; assigning a deactivated or unknown one anew is refused. Duplicates collapse.
 */
function planAssignedSet<Failure>(input: {
  requested: readonly string[];
  current: readonly string[];
  states: readonly AssignableState[];
  notFound: (id: string) => Failure;
  inactive: Failure;
}): Result<readonly string[], Failure> {
  const known = new Map(input.states.map((state) => [state.id, state]));
  const alreadyAssigned = new Set(input.current);
  const planned = [...new Set(input.requested)];
  for (const id of planned) {
    const state = known.get(id);
    if (!state) return err(input.notFound(id));
    if (!state.isActive && !alreadyAssigned.has(id)) return err(input.inactive);
  }
  return ok(planned);
}

export function planPersonLocations(input: {
  requested: readonly string[];
  current: readonly string[];
  locations: readonly AssignableState[];
}): Result<readonly string[], PersonLocationFailure> {
  return planAssignedSet({
    requested: input.requested,
    current: input.current,
    states: input.locations,
    notFound: () => locationNotFound,
    inactive: locationInactive,
  });
}

/** `location` is `null` when it does not exist. A deactivated location accepts no new people. */
export function planLocationPeople(input: {
  location: AssignableState | null;
  requested: readonly string[];
  current: readonly string[];
  people: readonly AssignableState[];
}): Result<readonly string[], PersonLocationFailure | LocationPeopleFailure> {
  if (!input.location) return err(locationNotFound);
  const alreadyAssigned = new Set(input.current);
  if (!input.location.isActive && input.requested.some((id) => !alreadyAssigned.has(id)))
    return err(locationInactive);
  return planAssignedSet<PersonLocationFailure | LocationPeopleFailure>({
    requested: input.requested,
    current: input.current,
    states: input.people,
    notFound: (id) => ({
      code: 'CATALOG_RECORD_NOT_FOUND',
      message: 'Відповідальну особу не знайдено',
      recordType: 'RESPONSIBLE_PERSON',
      recordId: id,
    }),
    inactive: { code: 'PERSON_INACTIVE', message: 'Особу деактивовано' },
  });
}
