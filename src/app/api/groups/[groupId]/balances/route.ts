import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { computeGroupNetBalances, simplifyDebts } from '@/services/balance.service';

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    const [, group, members, expenses, allocations] = await Promise.all([
      requireGroupMembership(groupId, user._id.toString()),
      Group.findById(groupId).select('defaultCurrency').lean(),
      GroupMember.find({ groupId, status: 'active' })
        .populate('userId', 'name username email avatar')
        .lean(),
      Expense.find({ groupId, status: 'active' })
        .select('totalAmountMinor currency groupCurrencyAmountMinor payerAllocations participantAllocations')
        .lean(),
      ExpenseSettlementAllocation.find({ groupId, status: 'confirmed' })
        .select('expenseId payerId recipientId amountMinor status')
        .lean(),
    ]);
    if (!group) return notFound('Group not found');

    const netMap = computeGroupNetBalances(expenses, allocations, group.defaultCurrency);
    const simplified = simplifyDebts(netMap, group.defaultCurrency);

    const memberBalances = members.map((m) => {
      const u = m.userId as unknown as {
        _id: { toString(): string };
        name: string;
        username: string;
        avatar?: string;
      };
      const uid = u._id.toString();
      return {
        userId: uid,
        name: u.name,
        username: u.username,
        avatar: u.avatar,
        netBalanceMinor: netMap.get(uid) ?? 0,
      };
    });

    return ok({
      groupId,
      currency: group.defaultCurrency,
      memberBalances,
      simplifiedPlan: simplified,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
