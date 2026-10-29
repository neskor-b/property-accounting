import {
  computeTemplateValues,
  validateComputations,
  validateGenerationValues,
} from '../../domain/document-templates';
import {
  buildTemplateForm,
  discardUnknownValues,
  type GenerationValues,
  type TemplateForm,
} from '../../domain/document-templates';
import { err, ok, type Result } from '../../domain/result';
import type {
  DocxTemplateEngine,
  TemplateListSource,
  TemplateSummary,
  DocumentTemplateReader,
  GeneratedDocumentSearch,
  GeneratedDocumentSummary,
} from './ports';
import type { TemplateFailure } from './failures';
import { templateNotFound } from './template-commands';
import type {
  ComputationPreviewDto,
  DocumentTemplateDetailsDto,
  GeneratedDocumentValuesDto,
  TemplateSummaryDto,
} from '../../shared/document-templates/contract';

function withoutBytes(template: TemplateListSource): TemplateSummary {
  return {
    id: template.id,
    name: template.name,
    sourceFileName: template.sourceFileName,
    sourceSha256: template.sourceSha256,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    generatedCount: template.generatedCount,
  };
}

function parseValues(json: string): Result<GenerationValues, TemplateFailure> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    // Stored values that are not JSON are damaged data, reported below as GENERATION_VALUES_INVALID.
    if (!(error instanceof SyntaxError)) throw error;
    parsed = null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  const record = parsed as Record<string, unknown>;
  if (
    Object.keys(record).length !== 2 ||
    typeof record.fields !== 'object' ||
    record.fields === null ||
    Array.isArray(record.fields) ||
    typeof record.lists !== 'object' ||
    record.lists === null ||
    Array.isArray(record.lists)
  )
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  const fields = record.fields as Record<string, unknown>;
  const lists = record.lists as Record<string, unknown>;
  if (
    Object.values(fields).some((value) => typeof value !== 'string') ||
    Object.values(lists).some(
      (rows) =>
        !Array.isArray(rows) ||
        rows.some(
          (row) =>
            typeof row !== 'object' ||
            row === null ||
            Array.isArray(row) ||
            Object.values(row).some((value) => typeof value !== 'string'),
        ),
    )
  )
    return err({
      code: 'GENERATION_VALUES_INVALID',
      message: 'Збережені значення документа пошкоджено',
      keys: [],
    });
  return ok(parsed as GenerationValues);
}

const generatedNotFound: TemplateFailure = {
  code: 'GENERATED_DOCUMENT_NOT_FOUND',
  message: 'Сформований документ не знайдено',
};
/** Reads template forms and generated values without opening write transactions. */
export class DocumentTemplateQueries {
  public constructor(
    private readonly reader: DocumentTemplateReader,
    private readonly engine: DocxTemplateEngine,
  ) {}
  private readForm(bytes: Uint8Array): Result<TemplateForm, TemplateFailure> {
    const tags = this.engine.readTags(bytes);
    return tags.ok ? buildTemplateForm(tags.value) : tags;
  }
  public async getTemplate(
    id: string,
  ): Promise<Result<DocumentTemplateDetailsDto, TemplateFailure>> {
    const templateResult = this.reader.findTemplate(id);
    if (!templateResult.ok) return templateResult;
    const template = templateResult.value;
    if (!template) return err(templateNotFound);
    const form = this.readForm(template.sourceBytes);
    if (!form.ok) return form;
    const summaryResult = this.reader.findSummary(id);
    if (!summaryResult.ok) return summaryResult;
    const summary = summaryResult.value;
    if (!summary) return err(templateNotFound);
    const settings = this.reader.settings(id);
    if (!settings.ok) return settings;
    return ok({
      template: {
        ...summary,
        fieldNames: [...form.value.fields, ...form.value.lists.map((list) => list.name)],
      },
      form: form.value,
      fieldKinds: settings.value.listFieldKinds,
      fieldCases: settings.value.listFieldCases,
      roles: settings.value.listRoles,
      fieldRoles: settings.value.listFieldRoles,
    });
  }

  public async previewComputations(input: {
    templateId: string;
    values: GenerationValues;
  }): Promise<Result<ComputationPreviewDto, TemplateFailure>> {
    const template = await this.getTemplate(input.templateId);
    if (!template.ok) return template;
    const { form, fieldKinds } = template.value;
    const configuration = validateComputations({ form, fieldKinds });
    if (!configuration.ok) return configuration;
    const values = validateGenerationValues(form, input.values);
    if (!values.ok) return values;
    const preview = computeTemplateValues({ form, fieldKinds, values: values.value });
    return ok({
      issues: preview.issues,
      values: {
        fields: { ...preview.values.fields },
        lists: Object.fromEntries(
          Object.entries(preview.values.lists).map(([name, rows]) => [
            name,
            rows.map((row) => ({ ...row })),
          ]),
        ),
      },
    });
  }

  public async readOriginal(
    id: string,
  ): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>> {
    const templateResult = this.reader.findTemplate(id);
    if (!templateResult.ok) return templateResult;
    const template = templateResult.value;
    return template
      ? ok({ fileName: template.sourceFileName, bytes: template.sourceBytes })
      : err(templateNotFound);
  }

  public async listTemplates(): Promise<Result<readonly TemplateSummaryDto[], TemplateFailure>> {
    const summaries: TemplateSummaryDto[] = [];
    const templates = this.reader.listTemplates();
    if (!templates.ok) return templates;
    for (const template of templates.value) {
      const form = this.readForm(template.sourceBytes);
      if (!form.ok) return form;
      summaries.push({
        ...withoutBytes(template),
        fieldNames: [...form.value.fields, ...form.value.lists.map((list) => list.name)],
      });
    }
    return ok(summaries);
  }

  public async listGenerated(
    search: GeneratedDocumentSearch,
  ): Promise<
    Result<{ items: readonly GeneratedDocumentSummary[]; total: number }, TemplateFailure>
  > {
    return this.reader.listGenerated(search);
  }

  public async readFile(
    id: string,
  ): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>> {
    const documentResult = this.reader.findGenerated(id);
    if (!documentResult.ok) return documentResult;
    const document = documentResult.value;
    return document
      ? ok({ fileName: document.fileName, bytes: document.fileBytes })
      : err(generatedNotFound);
  }

  public async getValues(id: string): Promise<Result<GeneratedDocumentValuesDto, TemplateFailure>> {
    const documentResult = this.reader.findGenerated(id);
    if (!documentResult.ok) return documentResult;
    const document = documentResult.value;
    if (!document) return err(generatedNotFound);
    const parsedValues = parseValues(document.inputValuesJson);
    if (!parsedValues.ok) return parsedValues;
    if (document.templateId === null)
      return err({ code: 'TEMPLATE_NOT_FOUND', message: 'Шаблон не знайдено' });
    const templateResult = this.reader.findTemplate(document.templateId);
    if (!templateResult.ok) return templateResult;
    const template = templateResult.value;
    if (!template) return err({ code: 'TEMPLATE_NOT_FOUND', message: 'Шаблон не знайдено' });
    const tags = this.engine.readTags(template.sourceBytes);
    if (!tags.ok) return tags;
    const form = buildTemplateForm(tags.value);
    if (!form.ok) return form;
    const current = discardUnknownValues(form.value, parsedValues.value);
    return ok({
      templateId: template.id,
      discardedLabels: current.discardedLabels,
      values: {
        fields: { ...current.values.fields },
        lists: Object.fromEntries(
          Object.entries(current.values.lists).map(([name, rows]) => [
            name,
            rows.map((row) => ({ ...row })),
          ]),
        ),
      },
    });
  }
}
