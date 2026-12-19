import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { SettlementTransaction } from '@/models/SettlementTransaction';

export async function GET(
  _request: Request,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { settlementId } = await context.params;

    const settlement = await SettlementTransaction.findById(settlementId)
      .populate('payerId', 'name username email avatar')
      .populate('recipientId', 'name username email avatar')
      .populate('groupId', 'name defaultCurrency')
      .populate('allocations.expenseId', 'title expenseDate totalAmountMinor currency settlementStatus')
      .lean();

    if (!settlement) return notFound('Settlement transaction not found');

    const groupId =
      typeof settlement.groupId === 'object' && '_id' in settlement.groupId
        ? (settlement.groupId as { _id: { toString(): string } })._id.toString()
        : String(settlement.groupId);

    await requireGroupMembership(groupId, user._id.toString());

    return ok({ settlement });
  } catch (err) {
    return handleApiError(err);
  }
}
