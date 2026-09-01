import type {
  AppError,
  BalanceCheckDto,
  BalanceConsistencyRepository,
} from '../../ports/operation-repository';
import type {
  HomeDashboardContentDto,
  HomeQueryRepository,
} from '../../ports/home-query-repository';
import { err, ok, type Result } from '../../../domain/result';

export type HomeBalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: HomeBalanceHealthDto;
};

function balanceHealth(check: BalanceCheckDto): HomeBalanceHealthDto {
  return check.wasConsistent ? { status: 'CONSISTENT' } : { status: 'MISMATCH' };
}

export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: BalanceConsistencyRepository,
  ) {}

  public async execute(): Promise<Result<HomeDashboardDto, AppError>> {
    const content = await this.homeQueries.getDashboardContent();
    const consistency = await this.balanceConsistency.checkBalances();
    if (!consistency.ok) {
      if (consistency.error.code === 'INCONSISTENT_JOURNAL') {
        return ok({
          ...content,
          balanceHealth: {
            status: 'UNREPLAYABLE',
            message: consistency.error.message,
          },
        });
      }
      return err(consistency.error);
    }
    return ok({ ...content, balanceHealth: balanceHealth(consistency.value) });
  }
}
