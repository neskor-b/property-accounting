import type { BalanceHealthDto } from '../../shared/operations/contract';
import type {
  HomeDashboardDto,
  HomeOverviewDto,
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

  public getRecentOperations(): Promise<Result<readonly HomeRecentOperationDto[], HomeFailure>> {
    return this.homeQueries.getRecentOperations();
  }

  public async getBalanceHealth(): Promise<Result<BalanceHealthDto, HomeFailure>> {
    return resolveBalanceHealth(await this.balanceConsistency.checkBalances());
  }

  public async getDashboard(): Promise<Result<HomeDashboardDto, HomeFailure>> {
    const content = await this.homeQueries.getDashboardContent();
    if (!content.ok) return content;
    const counts = await this.homeQueries.getConfigurationCounts();
    if (!counts.ok) return counts;
    const health = resolveBalanceHealth(await this.balanceConsistency.checkBalances());
    if (!health.ok) {
      return health;
    }
    return ok({
      ...content.value,
      balanceHealth: health.value,
      setupProgress: resolveSetupProgress(counts.value),
    });
  }
}
