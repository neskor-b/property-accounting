import { z } from 'zod';

export const documentTypeNameSchema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
});

export type DocumentTypeNameValues = z.infer<typeof documentTypeNameSchema>;

export const documentTypeRequirementsSchema = z.object({
  requiresNumber: z.boolean(),
  requiresDocumentDate: z.boolean(),
  requiresRegister: z.boolean(),
  requiresRegisterEntryNumber: z.boolean(),
});

export type DocumentTypeRequirementsValues = z.infer<typeof documentTypeRequirementsSchema>;
