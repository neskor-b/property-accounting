import { shareServiceValues } from '../../domain/document-templates';
import { ok, type Result } from '../../domain/result';
import type { ServiceValuesDto } from '../../shared/document-templates/contract';

/**
 * Formats the «Експлуатація: початок» and «Експлуатація: термін» texts of shares the user picks by
 * hand. Pure: it reads only the current day and never fails, no transaction.
 */
export class TemplateServiceQueries {
  public constructor(private readonly today: () => string) {}

  /** One text pair per date in request order; every term is counted to the same `asOf` day. */
  public values(input: {
    readonly dates: readonly (string | null)[];
  }): Promise<Result<ServiceValuesDto, never>> {
    const asOf = this.today();
    return Promise.resolve(
      ok({
        asOf,
        values: input.dates.map((servedSince) => ({
          servedSince,
          ...shareServiceValues({ servedSince, today: asOf }),
        })),
      }),
    );
  }
}
