import { formatUkrainianCount } from '../../../renderer/lib/format-ukrainian-count';
import type { CatalogRecordKind, ReferenceLinkDto } from '../../../shared/references/contract';

type Lead = 'в' | 'у маршруті' | '';

const cardForms = { one: 'картці', few: 'картках', many: 'картках', other: 'картки' };
const archivedForms = { one: 'архівна', few: 'архівні', many: 'архівних', other: 'архівної' };
const operationForms = { one: 'операції', few: 'операціях', many: 'операціях', other: 'операції' };
const draftForms = { one: 'чернетка', few: 'чернетки', many: 'чернеток', other: 'чернетки' };
const documentForms = {
  one: 'документі',
  few: 'документах',
  many: 'документах',
  other: 'документа',
};
const routeForms = { one: 'типу', few: 'типів', many: 'типів', other: 'типу' };
const personForms = { one: 'особу', few: 'особи', many: 'осіб', other: 'особи' };
const templateForms = { one: 'шаблоні', few: 'шаблонах', many: 'шаблонах', other: 'шаблона' };
const operationTypeForms = {
  one: 'типі операції',
  few: 'типах операцій',
  many: 'типах операцій',
  other: 'типу операцій',
};
const locationForms = { one: 'місцем', few: 'місцями', many: 'місцями', other: 'місця' };

function withSubcount(text: string, count: number, forms: typeof draftForms): string {
  return count > 0 ? `${text} (з них ${formatUkrainianCount(count, forms)})` : text;
}

/** One link as a phrase and the preposition it hangs on; the phrase of a link kind is fixed per kind. */
function phrase(
  kind: CatalogRecordKind,
  link: ReferenceLinkDto,
): { readonly lead: Lead; readonly text: string } {
  switch (link.code) {
    case 'INVENTORY_ITEM':
      return {
        lead: 'в',
        text: withSubcount(
          `${formatUkrainianCount(link.count, cardForms)} майна`,
          link.archivedCount,
          archivedForms,
        ),
      };
    case 'OPERATION':
      return {
        lead: 'в',
        text: withSubcount(
          formatUkrainianCount(link.count, operationForms),
          link.draftCount,
          draftForms,
        ),
      };
    case 'DOCUMENT':
      return { lead: 'в', text: formatUkrainianCount(link.count, documentForms) };
    case 'DOCUMENT_TYPE_ROUTE':
      return {
        lead: 'у маршруті',
        text: `${formatUkrainianCount(link.count, routeForms)} документа`,
      };
    case 'TEMPLATE_SETTING':
      return { lead: 'в', text: `${formatUkrainianCount(link.count, templateForms)} документів` };
    case 'ALLOWED_OPERATION_TYPE':
      return {
        lead: '',
        text: `дозволений як підстава в ${formatUkrainianCount(link.count, operationTypeForms)}`,
      };
    case 'LOCATION_ASSIGNMENT':
      return {
        lead: '',
        text:
          kind === 'LOCATION'
            ? `закріплено ${formatUkrainianCount(link.count, personForms)}`
            : `закріплено за ${formatUkrainianCount(link.count, locationForms)}`,
      };
  }
}

/**
 * «використовується в 12 картках майна (з них 2 архівні), 3 операціях (з них 1 чернетка); закріплено
 * 1 особу» — the links in their given order. Links hanging on a preposition share it; a link without
 * one is a standing fact about the record (a pinning, an allowance) rather than a use, and follows
 * after «; ».
 */
export function describeReferenceLinks(
  kind: CatalogRecordKind,
  links: readonly ReferenceLinkDto[],
): string {
  const phrases = links.map((link) => phrase(kind, link));
  const usage: string[] = [];
  let previousLead: Lead | null = null;
  for (const { lead, text } of phrases.filter(({ lead }) => lead !== '')) {
    usage.push(lead === previousLead ? text : `${lead} ${text}`);
    previousLead = lead;
  }
  return [
    ...(usage.length > 0 ? [`використовується ${usage.join(', ')}`] : []),
    ...phrases.filter(({ lead }) => lead === '').map(({ text }) => text),
  ].join('; ');
}
