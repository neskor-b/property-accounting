// Responsible people with requisites. See architecture.md, "Відповідальні особи з реквізитами —
// власна фіча, відмінювання — у `main`". `document-templates` reads people and requisites through
// the two query hooks.
export { createResponsiblePeopleRoutes } from './routes';
export { ResponsiblePeopleSection } from './ui/ResponsiblePeopleSection';
// Поле вибору особи, яке однаково потрібне формі генерації документа з шаблону.
export { PersonSelect } from './ui/PersonSelect';
export { useResponsiblePeopleQuery, usePersonAttributesQuery } from './api/responsible-people-api';
// Особи, закріплені за місцем: `operations` і `inventory` виносять їх угору у виборі особи.
export { usePeopleAssignedToLocation } from './model/usePeopleAssignedToLocation';
