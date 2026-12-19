import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';

export async function GET(
  _request: Request,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { settlementId } = await context.params;

    const tx = await SettlementTransaction.findById(settlementId).lean();
    if (!tx) return notFound('Settlement transaction not found');

    await requireGroupMembership(tx.groupId.toString(), user._id.toString());

    const allocations = await ExpenseSettlementAllocation.find({
      settlementTransactionId: tx._id,
    })
      .populate('expenseId', 'title expenseDate totalAmountMinor currency settlementStatus')
      .lean();

    return ok({ allocations });
  } catch (err) {
    return handleApiError(err);
  }
}
