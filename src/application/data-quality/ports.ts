import type { Result } from '../../domain/result';
import type { DataQualityGroupDto } from '../../shared/data-quality/contract';
import type { DataQualityFailure } from './failures';

/** The seven checks as groups, one per `DataQualityGroupCode`, in that order; reads only. */
export interface DataQualityReader {
  groups(): Result<readonly DataQualityGroupDto[], DataQualityFailure>;
}
