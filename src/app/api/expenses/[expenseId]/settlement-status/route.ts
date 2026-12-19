import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { getExpenseDebtsWithAllocations } from '@/services/settlement.service';

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const expense = await Expense.findById(expenseId).lean();
    if (!expense || expense.status === 'deleted') {
      return notFound('Expense not found');
    }

    await requireGroupMembership(expense.groupId.toString(), user._id.toString());

    const [debts, allocations] = await Promise.all([
      getExpenseDebtsWithAllocations(expenseId),
      ExpenseSettlementAllocation.find({ expenseId })
        .sort({ createdAt: -1 })
        .populate('payerId', 'name username')
        .populate('recipientId', 'name username')
        .populate('settlementTransactionId')
        .lean(),
    ]);

    const totalDebtMinor = debts.reduce((s, d) => s + d.originalDebtMinor, 0);
    const confirmedPaidMinor = debts.reduce((s, d) => s + d.confirmedPaidMinor, 0);
    const pendingPaidMinor = debts.reduce((s, d) => s + d.pendingPaidMinor, 0);
    const remainingMinor = debts.reduce((s, d) => s + d.remainingMinor, 0);
    const settlementPercentage =
      totalDebtMinor > 0 ? Math.round((confirmedPaidMinor / totalDebtMinor) * 100) : 100;

    return ok({
      expenseId,
      currency: expense.currency,
      totalAmountMinor: expense.totalAmountMinor,
      totalDebtMinor,
      confirmedPaidMinor,
      pendingPaidMinor,
      remainingMinor,
      settlementPercentage,
      settlementStatus: expense.settlementStatus,
      debts,
      allocations,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
