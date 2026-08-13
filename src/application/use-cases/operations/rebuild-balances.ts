import type { Result } from '../../../domain/result';
import type {
  AppError,
  BalanceCheckDto,
  BalanceRebuildRepository,
} from '../../ports/operation-repository';

export class RebuildBalances {
  public constructor(private readonly repository: BalanceRebuildRepository) {}

  public execute(): Promise<Result<BalanceCheckDto, AppError>> {
    return this.repository.rebuildBalances();
  }
}
