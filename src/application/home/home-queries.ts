import type { HomeDashboardDto } from '../../shared/home/contract';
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
