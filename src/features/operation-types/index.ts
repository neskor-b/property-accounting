// Operation types are configuration read by other features, plus the settings-tab panel that
// edits them and the type's own card route. Its public API is the single read hook the forms
// actually call, the panel, the quick-create button and the route factory the app router mounts.
// The "active, INCOMING primitive" rule of §8.2.1 is a decision of that screen and lives in its
// `model`, not here.
export { useOperationTypes } from './api/operation-type-api';
export { createOperationTypeRoutes } from './routes';

// The settings tab that edits operation types.
export { OperationTypeSection } from './ui/OperationTypeSection';

// A button with its dialog that creates a type of one mechanism without leaving the caller's screen.
export { OperationTypeQuickCreate } from './ui/OperationTypeQuickCreate';

// The list filter schema the settings route validates its search params with.
export {
  operationTypeMechanismFilterSchema,
  type OperationTypeListFilter,
} from './model/operation-type-list-filter';
