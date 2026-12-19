import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Group } from '@/models/Group';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { SettlementPlan } from '@/models/SettlementPlan';
import { computeGroupNetBalances, simplifyDebts } from '@/services/balance.service';

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString());

    const group = await Group.findById(groupId).lean();
    if (!group) return notFound('Group not found');

    const [expenses, allocations] = await Promise.all([
      Expense.find({ groupId, status: 'active' }).lean(),
      ExpenseSettlementAllocation.find({ groupId, status: 'confirmed' }).lean(),
    ]);

    const netMap = computeGroupNetBalances(expenses, allocations, group.defaultCurrency);
    const transfers = simplifyDebts(netMap, group.defaultCurrency);

    const plan = await SettlementPlan.create({
      groupId: group._id,
      currency: group.defaultCurrency,
      balanceSnapshot: Array.from(netMap.entries()).map(([userId, netBalanceMinor]) => ({
        userId,
        netBalanceMinor,
      })),
      proposedTransactions: transfers.map((t) => ({
        fromUserId: t.fromUserId,
        toUserId: t.toUserId,
        amountMinor: t.amountMinor,
      })),
      generatedBy: user._id,
    });

    return ok({
      planId: plan._id.toString(),
      currency: group.defaultCurrency,
      transfers,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
