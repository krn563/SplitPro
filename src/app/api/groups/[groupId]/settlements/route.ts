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
    await requireGroupMembership(groupId, user._id.toString());

    const settlements = await SettlementTransaction.find({ groupId })
      .sort({ paymentDate: -1, createdAt: -1 })
      .populate('payerId', 'name username avatar')
      .populate('recipientId', 'name username avatar')
      .populate('allocations.expenseId', 'title expenseDate totalAmountMinor currency')
      .lean();

    return ok({ settlements });
  } catch (err) {
    return handleApiError(err);
  }
}
