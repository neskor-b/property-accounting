// Responsible people with requisites. See architecture.md,
// «Відповідальні особи з реквізитами — власна фіча, відмінювання — у `main`». `document-templates` reads people and requisites through
// the two query hooks.
export { createResponsiblePeopleRoutes } from './routes';
export { ResponsiblePeopleSection } from './ui/ResponsiblePeopleSection';
// A person picker field equally needed by the document-from-template generation form.
export { PersonSelect } from './ui/PersonSelect';
export { useResponsiblePeopleQuery, usePersonAttributesQuery } from './api/responsible-people-api';
// People assigned to a place: `operations` and `inventory` lift them up in the person choice.
export { usePeopleAssignedToLocation } from './model/usePeopleAssignedToLocation';
