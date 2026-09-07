import { ok, type Result } from '../../../domain/result';
import type {
  DatabaseIntegrityChecks,
  MaintenanceError,
  StructureCheckDto,
} from '../../ports/database-maintenance';
import type { BalanceConsistencyRepository } from '../../ports/operation-repository';
import {
  resolveBalanceHealth,
  type BalanceHealthDto,
} from '../operations/balance-health';

export type DataIntegrityReportDto = {
  readonly checkedAt: string;
  readonly pages: StructureCheckDto['pages'];
  readonly references: StructureCheckDto['references'];
  readonly balances: BalanceHealthDto;
};

/**
 * Три рівні одного питання «чи цілі дані»: файл і сторінки, звʼязки між
 * рядками, і головний інваріант системи — журнал проти проєкції залишків.
 * Третій рівень бере наявний порт звірки, а не другу реалізацію формули.
 */
export class CheckDataIntegrity {
  public constructor(
    private readonly checks: DatabaseIntegrityChecks,
    private readonly balanceConsistency: BalanceConsistencyRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async execute(): Promise<Result<DataIntegrityReportDto, MaintenanceError>> {
    const structure = await this.checks.checkStructure();
    if (!structure.ok) {
      return structure;
    }

    const balances = resolveBalanceHealth(
      await this.balanceConsistency.checkBalances(),
    );
    if (!balances.ok) {
      return balances;
    }

    return ok({
      checkedAt: this.now().toISOString(),
      pages: structure.value.pages,
      references: structure.value.references,
      balances: balances.value,
    });
  }
}
