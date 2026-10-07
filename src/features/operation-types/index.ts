// Operation types are configuration read by other features, plus the settings-tab panel that
// edits them. Its public API is the single read hook the inventory creation form actually calls,
// and the panel itself. The "active, INCOMING primitive" rule of §8.2.1 is a decision of that
// screen and lives in its `model`, not here.
export { useOperationTypes } from './api/operation-type-api';

// The settings tab that edits operation types.
export { OperationTypeSection } from './ui/OperationTypeSection';

// The operation wizard names a mechanism for which there is no active type (share spec §5.1).
export { primitiveLabel } from './lib/primitive-label';
