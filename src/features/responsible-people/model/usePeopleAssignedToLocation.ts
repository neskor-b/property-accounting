import { useMemo } from 'react';
import { useResponsiblePeopleQuery } from '../api/responsible-people-api';

const none: ReadonlySet<string> = new Set();

// Закріплення — лише підказка вибору (рішення 56): набір не обмежує вибір, а лише виносить закріплених угору.
export function usePeopleAssignedToLocation(locationId: string): ReadonlySet<string> {
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  return useMemo(() => {
    if (locationId === '' || !people.data) return none;
    return new Set(people.data.filter((person) => person.locationIds.includes(locationId)).map((person) => person.id));
  }, [locationId, people.data]);
}
