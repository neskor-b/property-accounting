import type {
  AppError,
  BalanceConsistencyRepository,
} from '../../ports/operation-repository';
import type {
  HomeDashboardContentDto,
  HomeQueryRepository,
} from '../../ports/home-query-repository';
import {
  resolveBalanceHealth,
  type BalanceHealthDto,
} from '../operations/balance-health';
import { ok, type Result } from '../../../domain/result';

export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: BalanceHealthDto;
};

export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: BalanceConsistencyRepository,
  ) {}

  public async execute(): Promise<Result<HomeDashboardDto, AppError>> {
    const content = await this.homeQueries.getDashboardContent();
    const health = resolveBalanceHealth(
      await this.balanceConsistency.checkBalances(),
    );
    if (!health.ok) {
      return health;
    }
    return ok({ ...content, balanceHealth: health.value });
  }
}
