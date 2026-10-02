// Відповідальні особи з реквізитами (рішення 47). Публічний API: маршрути картки особи, вкладка налаштувань і два хуки,
// з яких `document-templates` бере перелік осіб та реквізитів для «Вибрати особу» й меню типу поля.
export { createResponsiblePeopleRoutes } from './routes';
export { ResponsiblePeopleSection } from './ui/ResponsiblePeopleSection';
// Поле вибору особи, яке однаково потрібне формі генерації документа з шаблону.
export { PersonSelect } from './ui/PersonSelect';
export { useResponsiblePeopleQuery, usePersonAttributesQuery } from './api/responsible-people-api';
