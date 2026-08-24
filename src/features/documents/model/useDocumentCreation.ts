import { useNavigate } from '@tanstack/react-router';
import type { DocumentSaveDto, PublicError } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';
import { DocumentsRendererError, useDocumentCreateMutation } from '../api/document-api';

function publicErrorOf(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof DocumentsRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося створити документ' };
}

/**
 * The saved document is read from the mutation's own data, never mirrored into state — the same
 * structure decision 23 gave the inventory wizard. Two consequences fall out of it for free: a
 * second press cannot create a second document, and the phase the form renders is always the phase
 * the server actually produced.
 *
 * Navigation is the normal ending (§8.4: the created document opens as a card). A warning keeps the
 * user here instead: §9 says a possible duplicate is reported *after* saving and offers no
 * cancellation, so the report has to be somewhere the user is still standing.
 */
export function useDocumentCreation() {
  const navigate = useNavigate();
  const create = useDocumentCreateMutation();
  const saved: DocumentSaveDto | null = create.data ?? null;

  async function saveDocument(request: DocumentCreateRequest): Promise<void> {
    try {
      const result = saved ?? (await create.mutateAsync(request));
      if (result.warnings.length === 0) {
        navigate({ to: '/documents/$documentId', params: { documentId: result.document.id } });
      }
    } catch {
      // The refusal already lives in the mutation state, and the form reads it from there (§9).
      return;
    }
  }

  return {
    saved,
    saveFailure: publicErrorOf(create.error),
    isSaving: create.isPending,
    saveDocument,
  };
}
