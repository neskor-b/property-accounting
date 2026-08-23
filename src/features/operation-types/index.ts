// Operation types are configuration read by other features; this feature owns no screen yet
// (roadmap item 9, §8.5 adds one). Its public API is the single read hook the inventory creation
// form actually calls. The "active, INCOMING primitive" rule of §8.2.1 is a decision of that
// screen and lives in its `model`, not here.
export { useOperationTypes } from './api/operation-type-api';
