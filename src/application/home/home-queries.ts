import type { BalanceHealthDto } from '../../shared/operations/contract';
import type {
  HomeOverviewDto,
  HomeRelationshipsDto,
  HomeRelationshipsRequest,
  HomeRemindersDto,
  HomeRecentOperationDto,
} from '../../shared/home/contract';
import type { HomeFailure } from './failures';

import type { OperationReader } from '../operations/ports';

import type { HomeReader } from './ports';

import { resolveBalanceHealth } from '../operations/balance-health';
import { resolveSetupProgress } from './setup-progress';

import { ok, type Result } from '../../domain/result';

/** Composes home screen content, setup progress and journal health without a write transaction. */
export class HomeQueries {
  public constructor(
    private readonly homeQueries: HomeReader,
    private readonly balanceConsistency: Pick<OperationReader, 'checkBalances'>,
  ) {}

  public async getOverview(): Promise<Result<HomeOverviewDto, HomeFailure>> {
    const overview = await this.homeQueries.getOverview();
    if (!overview.ok) return overview;
    const counts = await this.homeQueries.getConfigurationCounts();
    if (!counts.ok) return counts;
    return ok({ ...overview.value, setupProgress: resolveSetupProgress(counts.value) });
  }

  public getReminders(): Promise<Result<HomeRemindersDto, HomeFailure>> {
    return this.homeQueries.getReminders();
  }

  public getRelationships(
    request: HomeRelationshipsRequest,
  ): Promise<Result<HomeRelationshipsDto, HomeFailure>> {
    return this.homeQueries.getRelationships(request);
  }

  public getRecentOperations(): Promise<Result<readonly HomeRecentOperationDto[], HomeFailure>> {
    return this.homeQueries.getRecentOperations();
  }

  public async getBalanceHealth(): Promise<Result<BalanceHealthDto, HomeFailure>> {
    return resolveBalanceHealth(await this.balanceConsistency.checkBalances());
  }
}
