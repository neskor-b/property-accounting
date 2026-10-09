import type { Result } from '../../domain/result';
import type { HomeDashboardContentDto, ConfigurationCountsDto } from '../../shared/home/contract';
import type { HomeFailure } from './failures';

/** Screen-oriented home reads; each returns a typed refusal without opening a transaction. */
export interface HomeReader {
  getDashboardContent(): Promise<Result<HomeDashboardContentDto, HomeFailure>>;
  getConfigurationCounts(): Promise<Result<ConfigurationCountsDto, HomeFailure>>;
}
