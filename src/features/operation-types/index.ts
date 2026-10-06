// Operation types are configuration read by other features, plus the settings-tab panel that
// edits them. Its public API is the single read hook the inventory creation form actually calls,
// and the panel itself. The "active, INCOMING primitive" rule of §8.2.1 is a decision of that
// screen and lives in its `model`, not here.
export { useOperationTypes } from './api/operation-type-api';

// Панель вкладки екрана налаштувань: фіча, що володіє конфігурацією, володіє і єдиним екраном,
// який її редагує (docs/rules/renderer.md §3a, прецедент ReferenceSection).
export { OperationTypeSection } from './ui/OperationTypeSection';

// Майстер операції називає механізм, для якого немає активного типу (спека часток §5.1).
export { primitiveLabel } from './lib/primitive-label';
