import { err, ok, type Result } from './result';

export type PersonAttributeFailure =
  | { code: 'PERSON_ATTRIBUTE_NAME_REQUIRED'; message: 'Назва реквізиту має містити від 1 до 200 символів' }
  | { code: 'PERSON_ATTRIBUTE_NAME_TAKEN'; message: 'Реквізит з такою назвою вже є' }
  | { code: 'PERSON_ATTRIBUTE_NOT_FOUND'; message: 'Реквізит не знайдено' }
  | { code: 'PERSON_ATTRIBUTE_INACTIVE'; message: 'Реквізит деактивовано' }
  | { code: 'PERSON_ATTRIBUTE_VALUE_TOO_LONG'; message: 'Значення реквізиту має містити не більше 500 символів' };

const maxNameLength = 200;
const maxValueLength = 500;

export function normalizeAttributeName(name: string): Result<{ name: string; folded: string }, PersonAttributeFailure> {
  const normalized = name.trim();
  if (normalized.length === 0 || normalized.length > maxNameLength) {
    return err({ code: 'PERSON_ATTRIBUTE_NAME_REQUIRED', message: 'Назва реквізиту має містити від 1 до 200 символів' });
  }
  return ok({ name: normalized, folded: normalized.toLocaleLowerCase('uk-UA') });
}

export type AttributeValueChange = { attributeId: string; value: string };

/**
 * The request is the desired state of the active attributes: a blank value or an
 * active attribute missing from the request is removed. Inactive attributes keep
 * their stored values and may not appear in the request.
 */
export function planAttributeValues(input: {
  requested: readonly AttributeValueChange[];
  attributes: readonly { id: string; isActive: boolean }[];
}): Result<{ upserts: readonly AttributeValueChange[]; removals: readonly string[] }, PersonAttributeFailure> {
  const known = new Map(input.attributes.map((attribute) => [attribute.id, attribute]));
  const upserts: AttributeValueChange[] = [];
  const removals: string[] = [];
  const mentioned = new Set<string>();

  for (const change of input.requested) {
    const attribute = known.get(change.attributeId);
    if (!attribute) return err({ code: 'PERSON_ATTRIBUTE_NOT_FOUND', message: 'Реквізит не знайдено' });
    if (!attribute.isActive) return err({ code: 'PERSON_ATTRIBUTE_INACTIVE', message: 'Реквізит деактивовано' });
    const value = change.value.trim();
    if (value.length > maxValueLength) {
      return err({ code: 'PERSON_ATTRIBUTE_VALUE_TOO_LONG', message: 'Значення реквізиту має містити не більше 500 символів' });
    }
    mentioned.add(change.attributeId);
    if (value === '') removals.push(change.attributeId);
    else upserts.push({ attributeId: change.attributeId, value });
  }

  for (const attribute of input.attributes) {
    if (attribute.isActive && !mentioned.has(attribute.id)) removals.push(attribute.id);
  }
  return ok({ upserts, removals });
}

export type PersonLocationFailure =
  | { code: 'PERSON_LOCATION_NOT_FOUND'; message: 'Місце зберігання не знайдено' }
  | { code: 'PERSON_LOCATION_INACTIVE'; message: 'Місце зберігання деактивовано' };

/**
 * The request is the desired set of assignments. An assignment to a location that has been
 * deactivated since stays valid, so it never blocks other edits; a new one is refused.
 */
export function planLocationAssignments(input: {
  requested: readonly string[];
  current: readonly string[];
  locations: readonly { id: string; isActive: boolean }[];
}): Result<readonly string[], PersonLocationFailure> {
  const known = new Map(input.locations.map((location) => [location.id, location]));
  const alreadyAssigned = new Set(input.current);
  const planned = [...new Set(input.requested)];
  for (const id of planned) {
    const location = known.get(id);
    if (!location) return err({ code: 'PERSON_LOCATION_NOT_FOUND', message: 'Місце зберігання не знайдено' });
    if (!location.isActive && !alreadyAssigned.has(id)) {
      return err({ code: 'PERSON_LOCATION_INACTIVE', message: 'Місце зберігання деактивовано' });
    }
  }
  return ok(planned);
}

export type LocationAssignmentFailure =
  | PersonLocationFailure
  | { code: 'PERSON_INACTIVE'; message: 'Особу деактивовано' }
  | { code: 'CATALOG_RECORD_NOT_FOUND'; message: 'Відповідальну особу не знайдено'; recordType: 'RESPONSIBLE_PERSON'; recordId: string };

/** A new assignment needs an active location and an active person; removing one needs neither. */
export function planLocationAssignment(input: {
  location: { id: string; isActive: boolean } | null;
  person: { id: string; isActive: boolean } | null;
  personId: string;
}): Result<void, LocationAssignmentFailure> {
  if (!input.location) return err({ code: 'PERSON_LOCATION_NOT_FOUND', message: 'Місце зберігання не знайдено' });
  if (!input.location.isActive) return err({ code: 'PERSON_LOCATION_INACTIVE', message: 'Місце зберігання деактивовано' });
  if (!input.person) {
    return err({ code: 'CATALOG_RECORD_NOT_FOUND', message: 'Відповідальну особу не знайдено', recordType: 'RESPONSIBLE_PERSON', recordId: input.personId });
  }
  if (!input.person.isActive) return err({ code: 'PERSON_INACTIVE', message: 'Особу деактивовано' });
  return ok(undefined);
}
