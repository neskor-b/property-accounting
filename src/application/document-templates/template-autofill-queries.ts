import {
  autofillTargetsOf,
  buildTemplateForm,
  operationServiceStart,
  rankAutofillOperations,
  resolveOperationAutofill,
  shareServiceValues,
  type DateSource,
  type HolderSide,
  type SavedAutofillChoices,
} from '../../domain/document-templates';
import { err, ok, type Result } from '../../domain/result';
import type {
  AutofillHolderDto,
  AutofillOperationDto,
  TemplateAutofillDto,
} from '../../shared/document-templates/contract';
import type { InventorySummaryDto } from '../../shared/inventory/contract';
import type { ResponsiblePersonDto } from '../../shared/responsible-people/contract';
import { normalizeInventorySearch } from '../inventory/inventory-filters';
import type { InventoryReader } from '../inventory/ports';
import type { ResponsiblePeopleReader } from '../responsible-people/ports';
import type { TemplateFailure } from './failures';
import type {
  AutofillOperationRecord,
  DocumentTemplateReader,
  DocxTemplateEngine,
  TemplateAutofillReader,
} from './ports';
import { templateNotFound } from './template-commands';

/** The inventory search accepts at most this many ids per request. */
const CARD_IDS_PER_SEARCH = 200;

type SavedChoice = {
  readonly operationTypeId: string;
  readonly kind: 'ROLE' | 'FIELD';
  readonly target: string;
  readonly value: string;
};

const holderSides: readonly string[] = ['SOURCE', 'DESTINATION'] satisfies HolderSide[];
const fieldSources: readonly string[] = [
  'SOURCE',
  'DESTINATION',
  'OPERATION_DATE',
  'DOCUMENT_DATE',
] satisfies (HolderSide | DateSource)[];

function savedChoicesOf(
  choices: readonly SavedChoice[],
  operationTypeId: string,
): SavedAutofillChoices {
  const ofType = choices.filter((choice) => choice.operationTypeId === operationTypeId);
  return {
    roleSides: new Map(
      ofType
        .filter((choice) => choice.kind === 'ROLE' && holderSides.includes(choice.value))
        .map((choice) => [choice.target, choice.value as HolderSide]),
    ),
    fieldSources: new Map(
      ofType
        .filter((choice) => choice.kind === 'FIELD' && fieldSources.includes(choice.value))
        .map((choice) => [choice.target, choice.value as HolderSide | DateSource]),
    ),
  };
}

function holdersOf(
  operation: AutofillOperationRecord,
  people: ReadonlyMap<string, ResponsiblePersonDto>,
): AutofillHolderDto[] {
  const sides = [
    ['SOURCE', operation.source],
    ['DESTINATION', operation.destination],
  ] as const;
  return sides.flatMap(([side, holder]) =>
    holder === null
      ? []
      : [
          {
            side,
            locationId: holder.locationId,
            locationName: holder.locationName,
            person: holder.personId === null ? null : (people.get(holder.personId) ?? null),
          },
        ],
  );
}

/**
 * Reads, for a template and a document, every operation the document is the basis of together with
 * the template targets each one fills: holders with their people, line cards, saved choices of the
 * operation's type, coverage. Read only; no transaction.
 */
export class TemplateAutofillQueries {
  public constructor(
    private readonly templates: DocumentTemplateReader,
    private readonly autofill: TemplateAutofillReader,
    private readonly inventory: InventoryReader,
    private readonly people: ResponsiblePeopleReader,
    private readonly engine: DocxTemplateEngine,
    private readonly today: () => string,
  ) {}

  /**
   * Ranked by newest operation date, then newest creation. Fails with `TEMPLATE_NOT_FOUND` or `CATALOG_RECORD_NOT_FOUND` for the document.
   */
  public async forDocument(input: {
    templateId: string;
    documentId: string;
  }): Promise<Result<TemplateAutofillDto, TemplateFailure>> {
    const template = this.templates.findTemplate(input.templateId);
    if (!template.ok) return template;
    if (!template.value) return err(templateNotFound);
    const tags = this.engine.readTags(template.value.sourceBytes);
    if (!tags.ok) return tags;
    const form = buildTemplateForm(tags.value);
    if (!form.ok) return form;
    const settings = this.templates.settings(input.templateId);
    if (!settings.ok) return settings;
    const sources = this.autofill.documentSources(input.documentId);
    if (!sources.ok) return sources;
    if (!sources.value)
      return err({
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: 'Документ не знайдено',
        recordType: 'DOCUMENT',
        recordId: input.documentId,
      });
    const { documentDate, operations } = sources.value;
    const asOf = this.today();
    if (operations.length === 0) return ok({ documentDate, asOf, operations: [] });

    const saved = this.autofill.savedChoices({ templateId: input.templateId });
    if (!saved.ok) return saved;
    const cards = this.readCards(operations);
    if (!cards.ok) return cards;
    const people = this.people.listPeople({ includeInactive: true });
    if (!people.ok) return people;
    const peopleById = new Map(people.value.map((person) => [person.id, person]));

    const targets = autofillTargetsOf({
      form: form.value,
      fieldKinds: settings.value.listFieldKinds,
      roles: settings.value.listRoles,
    });
    const resolved = operations.map((operation) => {
      const autofill = resolveOperationAutofill({
        targets,
        operation: {
          primitive: operation.primitive,
          source: operation.source,
          destination: operation.destination,
          lineIds: operation.lines.map((line) => line.id),
          hasDocumentDate: documentDate !== null,
        },
        saved: savedChoicesOf(saved.value, operation.operationTypeId),
      });
      const dto: AutofillOperationDto = {
        id: operation.id,
        operationTypeId: operation.operationTypeId,
        operationTypeName: operation.operationTypeName,
        primitive: operation.primitive,
        state: operation.state,
        operationDate: operation.operationDate,
        createdAt: operation.createdAt,
        holders: holdersOf(operation, peopleById),
        lines: operation.lines.map((line) => {
          const item = cards.value.get(line.inventoryItemId);
          // operation_lines.inventory_item_id is a foreign key and the search reads every state.
          if (!item) throw new Error(`Inventory card ${line.inventoryItemId} was not read`);
          const servedSince = operationServiceStart({
            primitive: operation.primitive,
            operationDate: operation.operationDate,
            servedSince: line.servedSince,
          });
          return {
            lineId: line.id,
            item,
            quantityMilli: line.quantityMilli,
            service: { servedSince, ...shareServiceValues({ servedSince, today: asOf }) },
          };
        }),
        ...autofill,
      };
      return {
        id: operation.id,
        operationDate: operation.operationDate,
        createdAt: operation.createdAt,
        coverage: autofill.coverage,
        dto,
      };
    });
    return ok({
      documentDate,
      asOf,
      operations: rankAutofillOperations(resolved).map((entry) => entry.dto),
    });
  }

  private readCards(
    operations: readonly AutofillOperationRecord[],
  ): Result<ReadonlyMap<string, InventorySummaryDto>, TemplateFailure> {
    const ids = [
      ...new Set(
        operations.flatMap((operation) => operation.lines.map((line) => line.inventoryItemId)),
      ),
    ];
    const cards = new Map<string, InventorySummaryDto>();
    for (let start = 0; start < ids.length; start += CARD_IDS_PER_SEARCH) {
      const chunk = ids.slice(start, start + CARD_IDS_PER_SEARCH);
      const page = this.inventory.search(
        normalizeInventorySearch({
          query: '',
          ids: chunk,
          limit: chunk.length,
          offset: 0,
          state: 'ALL',
        }),
      );
      if (!page.ok) return page;
      for (const card of page.value.items) cards.set(card.id, card);
    }
    return ok(cards);
  }
}
