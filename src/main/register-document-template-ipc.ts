import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import {
  documentTemplateListRequestSchema,
  documentTemplateGetRequestSchema,
  documentTemplateImportRequestSchema,
  documentTemplateRenameRequestSchema,
  documentTemplateDeleteRequestSchema,
  documentTemplateOpenOriginalRequestSchema,
  documentTemplateSetFieldKindRequestSchema,
  documentTemplateInflectRequestSchema,
  documentTemplateSetFieldCaseRequestSchema,
  documentTemplateCreateRoleRequestSchema,
  documentTemplateRenameRoleRequestSchema,
  documentTemplateDeleteRoleRequestSchema,
  generatedDocumentGenerateRequestSchema,
  generatedDocumentListRequestSchema,
  generatedDocumentGetValuesRequestSchema,
  generatedDocumentRenameRequestSchema,
  generatedDocumentLinkRequestSchema,
  generatedDocumentUnlinkRequestSchema,
  generatedDocumentDeleteRequestSchema,
  generatedDocumentOpenRequestSchema,
  generatedDocumentSaveAsRequestSchema,
} from '../shared/schemas';
import type { PublicError, Result } from '../shared/ipc/result';
import { publicResult, register, type RegisterIpcHandlersInput } from './register-ipc';

const fileOpenFailure: PublicError = {
  code: 'FILE_OPEN_FAILED',
  message: 'Не вдалося відкрити файл документа',
};
const fileSaveFailure: PublicError = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти файл документа',
};
const sourceReadFailure: PublicError = {
  code: 'TEMPLATE_SOURCE_UNREADABLE',
  message: 'Не вдалося прочитати файл шаблону',
};

export function registerDocumentTemplateIpc(input: RegisterIpcHandlersInput): void {
  const {
    documentTemplates,
    templateRoles,
    generateDocument,
    generatedDocuments,
    inflectTemplateValues,
  } = input.services;
  const command = (channel: IpcChannel) => (result: Result<unknown>) =>
    publicResult({ result, diagnostics: input.diagnostics, channel });

  register(input, {
    channel: ipcChannels.documentTemplateList,
    schema: documentTemplateListRequestSchema,
    invoke: () => documentTemplates.list(),
    mapValue: command(ipcChannels.documentTemplateList),
  });
  register(input, {
    channel: ipcChannels.documentTemplateGet,
    schema: documentTemplateGetRequestSchema,
    invoke: ({ id }) => documentTemplates.get(id),
    mapValue: command(ipcChannels.documentTemplateGet),
  });
  register(input, {
    channel: ipcChannels.documentTemplateImport,
    schema: documentTemplateImportRequestSchema,
    invoke: async () => {
      let source: Awaited<ReturnType<RegisterIpcHandlersInput['chooseTemplateSource']>>;
      try {
        source = await input.chooseTemplateSource();
      } catch {
        return { ok: false as const, error: sourceReadFailure };
      }
      if (source === null) return { ok: true as const, value: { status: 'CANCELLED' as const } };
      const imported = await documentTemplates.import(source);
      return imported.ok
        ? { ok: true as const, value: { status: 'CREATED' as const, id: imported.value.id } }
        : imported;
    },
    mapValue: command(ipcChannels.documentTemplateImport),
  });
  register(input, {
    channel: ipcChannels.documentTemplateRename,
    schema: documentTemplateRenameRequestSchema,
    invoke: (request) => documentTemplates.rename(request),
    mapValue: command(ipcChannels.documentTemplateRename),
  });
  register(input, {
    channel: ipcChannels.documentTemplateDelete,
    schema: documentTemplateDeleteRequestSchema,
    invoke: ({ id }) => documentTemplates.delete(id),
    mapValue: command(ipcChannels.documentTemplateDelete),
  });
  register(input, {
    channel: ipcChannels.documentTemplateOpenOriginal,
    schema: documentTemplateOpenOriginalRequestSchema,
    invoke: async ({ id }) => {
      const original = await documentTemplates.readOriginal(id);
      if (!original.ok) return original;
      try {
        return { ok: true as const, value: await input.openReadOnlyCopy(original.value) };
      } catch {
        return { ok: false as const, error: fileOpenFailure };
      }
    },
    mapValue: command(ipcChannels.documentTemplateOpenOriginal),
  });
  register(input, {
    channel: ipcChannels.documentTemplateSetFieldKind,
    schema: documentTemplateSetFieldKindRequestSchema,
    invoke: ({ id, list, name, kind, attributeId, role }) =>
      documentTemplates.setFieldKind({ templateId: id, list, name, kind, attributeId, role }),
    mapValue: command(ipcChannels.documentTemplateSetFieldKind),
  });
  register(input, {
    channel: ipcChannels.documentTemplateSetFieldCase,
    schema: documentTemplateSetFieldCaseRequestSchema,
    invoke: ({ id, list, name, grammaticalCase }) =>
      documentTemplates.setFieldCase({ templateId: id, list, name, grammaticalCase }),
    mapValue: command(ipcChannels.documentTemplateSetFieldCase),
  });
  register(input, {
    channel: ipcChannels.documentTemplateCreateRole,
    schema: documentTemplateCreateRoleRequestSchema,
    invoke: ({ id, list, name }) => templateRoles.create({ templateId: id, list, name }),
    mapValue: command(ipcChannels.documentTemplateCreateRole),
  });
  register(input, {
    channel: ipcChannels.documentTemplateRenameRole,
    schema: documentTemplateRenameRoleRequestSchema,
    invoke: ({ id, roleId, name }) => templateRoles.rename({ templateId: id, roleId, name }),
    mapValue: command(ipcChannels.documentTemplateRenameRole),
  });
  register(input, {
    channel: ipcChannels.documentTemplateDeleteRole,
    schema: documentTemplateDeleteRoleRequestSchema,
    invoke: ({ id, roleId }) => templateRoles.delete({ templateId: id, roleId }),
    mapValue: command(ipcChannels.documentTemplateDeleteRole),
  });
  register(input, {
    channel: ipcChannels.documentTemplateInflect,
    schema: documentTemplateInflectRequestSchema,
    invoke: ({ items }) => inflectTemplateValues.inflect(items),
    mapValue: command(ipcChannels.documentTemplateInflect),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentGenerate,
    schema: generatedDocumentGenerateRequestSchema,
    invoke: (request) => generateDocument.generate(request),
    mapValue: command(ipcChannels.generatedDocumentGenerate),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentList,
    schema: generatedDocumentListRequestSchema,
    invoke: (request) => generatedDocuments.list(request),
    mapValue: command(ipcChannels.generatedDocumentList),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentGetValues,
    schema: generatedDocumentGetValuesRequestSchema,
    invoke: ({ id }) => generatedDocuments.getValues(id),
    mapValue: command(ipcChannels.generatedDocumentGetValues),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentRename,
    schema: generatedDocumentRenameRequestSchema,
    invoke: (request) => generatedDocuments.rename(request),
    mapValue: command(ipcChannels.generatedDocumentRename),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentLink,
    schema: generatedDocumentLinkRequestSchema,
    invoke: (request) => generatedDocuments.link(request),
    mapValue: command(ipcChannels.generatedDocumentLink),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentUnlink,
    schema: generatedDocumentUnlinkRequestSchema,
    invoke: ({ id }) => generatedDocuments.unlink(id),
    mapValue: command(ipcChannels.generatedDocumentUnlink),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentDelete,
    schema: generatedDocumentDeleteRequestSchema,
    invoke: ({ id }) => generatedDocuments.delete(id),
    mapValue: command(ipcChannels.generatedDocumentDelete),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentOpen,
    schema: generatedDocumentOpenRequestSchema,
    invoke: async ({ id }) => {
      const file = await generatedDocuments.readFile(id);
      if (!file.ok) return file;
      try {
        return { ok: true as const, value: await input.openReadOnlyCopy(file.value) };
      } catch {
        return { ok: false as const, error: fileOpenFailure };
      }
    },
    mapValue: command(ipcChannels.generatedDocumentOpen),
  });
  register(input, {
    channel: ipcChannels.generatedDocumentSaveAs,
    schema: generatedDocumentSaveAsRequestSchema,
    invoke: async ({ id }) => {
      const file = await generatedDocuments.readFile(id);
      if (!file.ok) return file;
      try {
        const destination = await input.chooseGeneratedDestination(file.value.fileName);
        if (destination === null)
          return { ok: true as const, value: { status: 'CANCELLED' as const } };
        input.writeFile(destination, file.value.bytes);
        return { ok: true as const, value: { status: 'SAVED' as const } };
      } catch {
        return { ok: false as const, error: fileSaveFailure };
      }
    },
    mapValue: command(ipcChannels.generatedDocumentSaveAs),
  });
}
