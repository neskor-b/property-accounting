import { DocumentTemplateQueries } from '../../application/document-templates/document-template-queries';
import { SqliteDocumentTemplateReader } from '../../infrastructure/database/document-templates/sqlite-document-template-reader';
import { TemplateAutofillQueries } from '../../application/document-templates/template-autofill-queries';
import { TemplateServiceQueries } from '../../application/document-templates/template-service-queries';
import { SqliteTemplateAutofillReader } from '../../infrastructure/database/document-templates/sqlite-template-autofill-reader';
import { SqliteInventoryReader } from '../../infrastructure/database/inventory/sqlite-inventory-reader';
import { SqliteResponsiblePeopleReader } from '../../infrastructure/database/responsible-people/sqlite-responsible-people-reader';
import { createHash } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { GenerateDocument } from '../../application/document-templates/generate-document';
import { GeneratedDocumentCommands } from '../../application/document-templates/generated-document-commands';
import { InflectTemplateValues } from '../../application/document-templates/inflect-template-values';
import { TemplateCommands } from '../../application/document-templates/template-commands';
import { TemplateRoleCommands } from '../../application/document-templates/template-role-commands';
import { SqliteGeneratedDocumentWriter } from '../../infrastructure/database/document-templates/sqlite-generated-document-writer';
import { SqliteTemplateAutofillWriter } from '../../infrastructure/database/document-templates/sqlite-template-autofill-writer';
import { SqliteTemplateWriter } from '../../infrastructure/database/document-templates/sqlite-template-writer';
import { DocxtemplaterTemplateEngine } from '../../infrastructure/docx/docxtemplater-template-engine';
import { ShevchenkoInflector } from '../../infrastructure/inflection/shevchenko-inflector';
import { err, ok } from '../../domain/result';
import {
  documentTemplatesChannels,
  generatedDocumentsChannels,
} from '../../shared/document-templates/contract';
import type { PublicError } from '../../shared/ipc/result';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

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

/** What the `documentTemplates` and `generatedDocuments` channels call, plus the desktop file access. */
export type DocumentTemplatesModule = {
  readonly templates: Pick<
    TemplateCommands<BetterSqlite3.Database>,
    'import' | 'rename' | 'delete' | 'setFieldKind' | 'setFieldCase'
  >;
  readonly roles: Pick<
    TemplateRoleCommands<BetterSqlite3.Database>,
    'create' | 'rename' | 'delete'
  >;
  readonly inflection: Pick<InflectTemplateValues, 'inflect'>;
  readonly generation: Pick<GenerateDocument<BetterSqlite3.Database>, 'generate'>;
  readonly generated: Pick<
    GeneratedDocumentCommands<BetterSqlite3.Database>,
    'rename' | 'link' | 'unlink' | 'delete'
  >;
  readonly queries: Pick<
    DocumentTemplateQueries,
    | 'previewComputations'
    | 'listTemplates'
    | 'getTemplate'
    | 'readOriginal'
    | 'listGenerated'
    | 'getValues'
    | 'readFile'
  >;
  readonly autofill: Pick<TemplateAutofillQueries, 'forDocument'>;
  readonly serviceValues: Pick<TemplateServiceQueries, 'values'>;
  readonly desktop: ModuleContext['dialogs'] & ModuleContext['fileAccess'];
};

/** Wires the document-template commands to the SQLite writers, the docx engine and the inflector. */
export function createDocumentTemplatesModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system' | 'dialogs' | 'fileAccess'>,
): DocumentTemplatesModule {
  const templates = new SqliteTemplateWriter();
  const generated = new SqliteGeneratedDocumentWriter();
  const engine = new DocxtemplaterTemplateEngine();
  return {
    templates: new TemplateCommands(context.transactions, templates, engine, {
      createId: context.system.createId,
      sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
    }),
    roles: new TemplateRoleCommands(context.transactions, templates, engine),
    inflection: new InflectTemplateValues(new ShevchenkoInflector()),
    generation: new GenerateDocument(
      context.transactions,
      templates,
      generated,
      new SqliteTemplateAutofillWriter(),
      engine,
    ),
    generated: new GeneratedDocumentCommands(context.transactions, generated),
    queries: new DocumentTemplateQueries(new SqliteDocumentTemplateReader(context.sqlite), engine),
    autofill: new TemplateAutofillQueries(
      new SqliteDocumentTemplateReader(context.sqlite),
      new SqliteTemplateAutofillReader(context.sqlite),
      new SqliteInventoryReader(context.sqlite),
      new SqliteResponsiblePeopleReader(context.sqlite),
      engine,
      context.system.today,
    ),
    serviceValues: new TemplateServiceQueries(context.system.today),
    desktop: { ...context.dialogs, ...context.fileAccess },
  };
}

/** Registers every channel of the `documentTemplates` and `generatedDocuments` namespaces. */
export function registerDocumentTemplatesIpc(
  handle: Handle,
  module: DocumentTemplatesModule,
): void {
  const { desktop } = module;
  handle(documentTemplatesChannels.list, () => module.queries.listTemplates());
  handle(documentTemplatesChannels.get, ({ id }) => module.queries.getTemplate(id));
  handle(documentTemplatesChannels.import, async () => {
    let source: Awaited<ReturnType<typeof desktop.chooseTemplateSource>>;
    try {
      source = await desktop.chooseTemplateSource();
    } catch {
      return err(sourceReadFailure);
    }
    if (source === null) return ok({ status: 'CANCELLED' as const });
    const imported = await module.templates.import(source);
    return imported.ok ? ok({ status: 'CREATED' as const, id: imported.value.id }) : imported;
  });
  handle(documentTemplatesChannels.rename, (request) => module.templates.rename(request));
  handle(documentTemplatesChannels.delete, ({ id }) => module.templates.delete(id));
  handle(documentTemplatesChannels.openOriginal, async ({ id }) => {
    const original = await module.queries.readOriginal(id);
    if (!original.ok) return original;
    try {
      return ok(await desktop.openReadOnlyCopy(original.value));
    } catch {
      return err(fileOpenFailure);
    }
  });
  handle(documentTemplatesChannels.previewComputations, (request) =>
    module.queries.previewComputations(request),
  );
  handle(
    documentTemplatesChannels.setFieldKind,
    ({ id, list, name, kind, attributeId, role, computation }) =>
      module.templates.setFieldKind({
        templateId: id,
        list,
        name,
        kind,
        attributeId,
        role,
        computation,
      }),
  );
  handle(documentTemplatesChannels.setFieldCase, ({ id, list, name, grammaticalCase }) =>
    module.templates.setFieldCase({ templateId: id, list, name, grammaticalCase }),
  );
  handle(documentTemplatesChannels.createRole, ({ id, list, name }) =>
    module.roles.create({ templateId: id, list, name }),
  );
  handle(documentTemplatesChannels.renameRole, ({ id, roleId, name }) =>
    module.roles.rename({ templateId: id, roleId, name }),
  );
  handle(documentTemplatesChannels.deleteRole, ({ id, roleId }) =>
    module.roles.delete({ templateId: id, roleId }),
  );
  handle(documentTemplatesChannels.inflect, ({ items }) => module.inflection.inflect(items));
  handle(documentTemplatesChannels.autofill, (request) => module.autofill.forDocument(request));
  handle(documentTemplatesChannels.serviceValues, (request) =>
    module.serviceValues.values(request),
  );

  handle(generatedDocumentsChannels.generate, (request) => module.generation.generate(request));
  handle(generatedDocumentsChannels.list, (request) => module.queries.listGenerated(request));
  handle(generatedDocumentsChannels.getValues, ({ id }) => module.queries.getValues(id));
  handle(generatedDocumentsChannels.rename, (request) => module.generated.rename(request));
  handle(generatedDocumentsChannels.link, (request) => module.generated.link(request));
  handle(generatedDocumentsChannels.unlink, ({ id }) => module.generated.unlink(id));
  handle(generatedDocumentsChannels.delete, ({ id }) => module.generated.delete(id));
  handle(generatedDocumentsChannels.open, async ({ id }) => {
    const file = await module.queries.readFile(id);
    if (!file.ok) return file;
    try {
      return ok(await desktop.openReadOnlyCopy(file.value));
    } catch {
      return err(fileOpenFailure);
    }
  });
  handle(generatedDocumentsChannels.saveAs, async ({ id }) => {
    const file = await module.queries.readFile(id);
    if (!file.ok) return file;
    try {
      const destination = await desktop.chooseGeneratedDestination(file.value.fileName);
      if (destination === null) return ok({ status: 'CANCELLED' as const });
      desktop.writeFile(destination, file.value.bytes);
      return ok({ status: 'SAVED' as const });
    } catch {
      return err(fileSaveFailure);
    }
  });
}
