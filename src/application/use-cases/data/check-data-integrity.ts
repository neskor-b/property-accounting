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
 * Three levels of one question, "is the data intact": the file and pages, the links between
 * rows, and the main invariant of the system — the journal against the balance projection.
 * The third level takes the existing reconciliation port, not a second implementation of the formula.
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
