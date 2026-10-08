import { useMemo } from 'react';
import { useResponsiblePeopleQuery } from '../api/responsible-people-api';

const none: ReadonlySet<string> = new Set();

/** Ids of active people assigned to `locationId`; empty for `''`. A hint that lifts them to the
 * top of a person select, never a restriction (see architecture.md, "Закріплення осіб за місцями"). */
export function usePeopleAssignedToLocation(locationId: string): ReadonlySet<string> {
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  return useMemo(() => {
    if (locationId === '' || !people.data) return none;
    return new Set(
      people.data
        .filter((person) => person.locationIds.includes(locationId))
        .map((person) => person.id),
    );
  }, [locationId, people.data]);
}
