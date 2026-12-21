import type { ClientSession, Connection } from "mongoose";
import { MargAccountingService, type PostJournalInput } from "@/lib/marg/accounting.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";

function isTransactionUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("Transaction numbers are only allowed on a replica set") ||
    msg.includes("transactions are not supported")
  );
}

export class MargPostingEngine {
  /**
   * Executes a multi-document accounting operation inside a MongoDB transaction
   * when the deployment supports replica-set transactions, falling back gracefully
   * to sequential execution on standalone dev MongoDB instances.
   */
  static async runInTransaction<T>(
    conn: Connection,
    work: (session?: ClientSession) => Promise<T>
  ): Promise<T> {
    const session = await conn.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } catch (err) {
      if (isTransactionUnsupportedError(err)) {
        return work(undefined);
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  static async postManualJournal(
    conn: Connection,
    input: Omit<PostJournalInput, "voucherNo" | "financialYearId"> & { voucherNo?: string }
  ) {
    return this.runInTransaction(conn, async (session) => {
      await MargAccountingService.seedCompanyChartOfAccounts(
        conn,
        input.tenantId,
        input.companyId,
        session
      );

      const fy = await MargFinancialYearService.ensureActive(
        conn,
        input.tenantId,
        input.companyId,
        input.voucherDate,
        session
      );
      MargFinancialYearService.assertPeriodOpen(fy);

      const voucherNo =
        input.voucherNo ||
        (await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: input.tenantId,
          companyId: input.companyId,
          financialYearId: String(fy._id),
          voucherType: "JOURNAL",
          session,
        }));

      return MargAccountingService.postJournal(
        conn,
        {
          ...input,
          financialYearId: String(fy._id),
          voucherNo,
        },
        session
      );
    });
  }

  static async reverseJournal(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      journalId: string;
      reversedById: string;
      reason?: string;
      reversalDate?: Date;
    }
  ) {
    return this.runInTransaction(conn, async (session) => {
      const reversalDate = params.reversalDate || new Date();
      const fy = await MargFinancialYearService.ensureActive(
        conn,
        params.tenantId,
        params.companyId,
        reversalDate,
        session
      );
      const voucherNo = await MargNumberingService.getNextVoucherNumber(conn, {
        tenantId: params.tenantId,
        companyId: params.companyId,
        financialYearId: String(fy._id),
        voucherType: "JOURNAL",
        session,
      });

      return MargAccountingService.reverseJournal(
        conn,
        {
          ...params,
          reversalDate,
          voucherNo,
        },
        session
      );
    });
  }
}
