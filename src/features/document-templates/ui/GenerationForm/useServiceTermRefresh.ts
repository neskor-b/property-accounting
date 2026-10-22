import { useState } from 'react';
import type { UseFormGetValues } from 'react-hook-form';
import type { TemplateFormDto } from '../../../../shared/document-templates/contract';
import { useTemplateServiceValuesLoader } from '../../api/document-template-api';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import type { TemplateSettings } from '../../model/operation-autofill';
import { serviceTermCells } from '../../model/service-term-cells';
import type { GenerationInflection } from './useGenerationInflection';

// The service-values channel takes at most this many dates.
const DATES_PER_REQUEST = 200;

type Form = {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly getValues: UseFormGetValues<GenerationFormValues>;
  readonly writeCell: GenerationInflection['writeCell'];
};

/**
 * Brings the «Експлуатація: термін» texts the form filled by itself up to the day of generation,
 * so a form left open past midnight does not produce a stale term. Only unedited automatic terms
 * are rewritten, from the same service start; the start dates, texts the user typed or kept and a
 * repeated document's saved texts never change. `failed` stays set after a refused or failed read
 * until the next successful `refresh`, and the form keeps every value.
 */
export function useServiceTermRefresh({ form, settings, getValues, writeCell }: Form) {
  const loadServiceValues = useTemplateServiceValuesLoader();
  const [failed, setFailed] = useState(false);

  async function refresh(): Promise<boolean> {
    const cells = serviceTermCells({ form, settings, values: getValues() });
    if (cells.length === 0) {
      setFailed(false);
      return true;
    }
    const dates = [...new Set(cells.map((cell) => cell.servedSince))];
    try {
      const termOf = new Map<string, string>();
      for (let start = 0; start < dates.length; start += DATES_PER_REQUEST) {
        const chunk = dates.slice(start, start + DATES_PER_REQUEST);
        const answer = await loadServiceValues(chunk);
        chunk.forEach((date, index) => termOf.set(date, answer.values[index].term));
      }
      for (const cell of cells) {
        const term = termOf.get(cell.servedSince);
        const current = getValues(cell.path);
        // A cell the user edited while the answer was on its way is theirs now.
        if (term === undefined || current.value !== cell.before.value) continue;
        if (term === current.value) continue;
        writeCell(cell.path, {
          value: term,
          source: { base: term, result: term, gender: null },
          fromOperation: current.fromOperation,
        });
      }
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }

  return { refresh, failed };
}
