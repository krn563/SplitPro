import { handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { SettlementTransaction } from '@/models/SettlementTransaction';

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    const [, settlements] = await Promise.all([
      requireGroupMembership(groupId, user._id.toString()),
      SettlementTransaction.find({ groupId })
        .select('payerId recipientId totalAmountMinor currency transactionType status paymentMethod paymentDate allocations')
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(50)
        .populate('payerId', 'name username avatar')
        .populate('recipientId', 'name username avatar')
        .populate('allocations.expenseId', 'title expenseDate totalAmountMinor currency')
        .lean(),
    ]);

    return ok({ settlements });
  } catch (err) {
    return handleApiError(err);
  }
}
