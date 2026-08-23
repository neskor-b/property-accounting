// Operations own no screen yet (roadmap item 7 adds the journal, card and wizard). The public API
// is the posting mutation the inventory creation form calls, plus the typed error it narrows on
// to place a refusal next to the field that fixes it (§9).
export { OperationsRendererError, usePostOperationMutation } from './api/operation-api';
