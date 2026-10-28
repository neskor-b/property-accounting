import { z } from 'zod';
import { identifierSchema } from '../ipc/identifier';

/** Maximum distinct basis document types in configuration and in each operation/import basis set. */
export const maxBasisDocumentTypes = 50;

/** Submitted basis identifiers share the configuration capacity and cannot repeat a document. */
export const basisDocumentIdsSchema = z
  .array(identifierSchema)
  .max(maxBasisDocumentTypes)
  .refine((ids) => new Set(ids).size === ids.length, 'Документ повторюється');
