import { ok, type Result } from '../../domain/result';
import type { DataQualityReportDto } from '../../shared/data-quality/contract';
import type { DataQualityFailure } from './failures';
import type { DataQualityReader } from './ports';

/** The data-quality report: what the reader found and when it was asked. Never writes. */
export class DataQualityQueries {
  public constructor(
    private readonly reader: DataQualityReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public report(): Promise<Result<DataQualityReportDto, DataQualityFailure>> {
    const groups = this.reader.groups();
    if (!groups.ok) return Promise.resolve(groups);
    return Promise.resolve(ok({ checkedAt: this.now().toISOString(), groups: groups.value }));
  }
}
