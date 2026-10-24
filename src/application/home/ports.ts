import type { Result } from '../../domain/result';
import type {
  ConfigurationCountsDto,
  HomeOverviewDto,
  HomeRelationshipsDto,
  HomeRelationshipsRequest,
  HomeRemindersDto,
  HomeRecentOperationDto,
} from '../../shared/home/contract';
import type { HomeFailure } from './failures';

/** Screen-oriented home reads; each returns a typed refusal without opening a transaction. */
export interface HomeReader {
  getOverview(): Promise<Result<Omit<HomeOverviewDto, 'setupProgress'>, HomeFailure>>;
  getRelationships(
    request: HomeRelationshipsRequest,
  ): Promise<Result<HomeRelationshipsDto, HomeFailure>>;
  getReminders(): Promise<Result<HomeRemindersDto, HomeFailure>>;
  getRecentOperations(): Promise<Result<readonly HomeRecentOperationDto[], HomeFailure>>;
  getConfigurationCounts(): Promise<Result<ConfigurationCountsDto, HomeFailure>>;
}
