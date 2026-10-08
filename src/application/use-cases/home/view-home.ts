import type { BalanceHealthDto } from '../../../shared/operations/contract';
import type { OperationReader } from '../../operations/ports';
import type { AppError } from '../../ports/operation-repository';
import type {
  HomeDashboardContentDto,
  HomeQueryRepository,
} from '../../ports/home-query-repository';
import { resolveBalanceHealth } from '../../operations/balance-health';
import { resolveSetupProgress, type SetupProgressDto } from './setup-progress';
import { ok, type Result } from '../../../domain/result';

export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: BalanceHealthDto;
  readonly setupProgress: SetupProgressDto;
};

export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: Pick<OperationReader, 'checkBalances'>,
  ) {}

  public async execute(): Promise<Result<HomeDashboardDto, AppError>> {
    const content = await this.homeQueries.getDashboardContent();
    const counts = await this.homeQueries.getConfigurationCounts();
    const health = resolveBalanceHealth(await this.balanceConsistency.checkBalances());
    if (!health.ok) {
      return health;
    }
    return ok({
      ...content,
      balanceHealth: health.value,
      setupProgress: resolveSetupProgress(counts),
    });
  }
}
