import { connectDB } from '@/lib/db/connection';
import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { Friendship } from '@/models/Friendship';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { computeExpensePairwiseDebts } from '@/services/balance.service';

export async function GET(
  _request: Request,
  context: { params: Promise<{ friendshipId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { friendshipId } = await context.params;
    await connectDB();

    const myId = user._id.toString();
    const friendship = await Friendship.findById(friendshipId)
      .populate('requesterId', 'name username email avatar preferredCurrency')
      .populate('recipientId', 'name username email avatar preferredCurrency')
      .lean();

    if (!friendship || friendship.status !== 'accepted') {
      return notFound('Friendship not found');
    }

    const reqUser = friendship.requesterId as unknown as {
      _id: { toString(): string };
      name: string;
      username: string;
      email: string;
      avatar?: string;
    };
    const recUser = friendship.recipientId as unknown as typeof reqUser;

    if (reqUser._id.toString() !== myId && recUser._id.toString() !== myId) {
      return notFound('Friendship not found');
    }

    const friendUser = reqUser._id.toString() === myId ? recUser : reqUser;
    const friendId = friendUser._id.toString();

    // Find all active groups where BOTH user and friend are active members
    const [myMemberships, friendMemberships] = await Promise.all([
      GroupMember.find({ userId: user._id, status: 'active' }).lean(),
      GroupMember.find({ userId: friendId, status: 'active' }).lean(),
    ]);

    const friendGroupSet = new Set(friendMemberships.map((m) => m.groupId.toString()));
    const sharedGroupIds = myMemberships
      .map((m) => m.groupId)
      .filter((gid) => friendGroupSet.has(gid.toString()));

    const [groups, expenses, allocations, settlements] = await Promise.all([
      Group.find({ _id: { $in: sharedGroupIds }, archived: false }).lean(),
      Expense.find({
        groupId: { $in: sharedGroupIds },
        status: 'active',
        approvalStatus: { $ne: 'pending_acceptance' },
        $or: [
          { 'payerAllocations.userId': { $in: [user._id, friendId] } },
          { 'participantAllocations.userId': { $in: [user._id, friendId] } },
        ],
      })
        .sort({ expenseDate: -1, createdAt: -1 })
        .populate('groupId', 'name isDirect defaultCurrency')
        .populate('createdBy', 'name username')
        .populate('payerAllocations.userId', 'name username')
        .populate('participantAllocations.userId', 'name username')
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: sharedGroupIds },
        status: { $in: ['confirmed', 'pending'] },
      }).lean(),
      SettlementTransaction.find({
        groupId: { $in: sharedGroupIds },
        $or: [
          { payerId: user._id, recipientId: friendId },
          { payerId: friendId, recipientId: user._id },
        ],
      })
        .sort({ paymentDate: -1, createdAt: -1 })
        .populate('payerId', 'name username')
        .populate('recipientId', 'name username')
        .populate('groupId', 'name isDirect')
        .populate('allocations.expenseId', 'title')
        .lean(),
    ]);

    const preferredCurrency = user.preferredCurrency;
    let totalYouOweMinor = 0;
    let totalTheyOweYouMinor = 0;

    const sharedExpenses = expenses
      .map((exp) => {
        const debts = computeExpensePairwiseDebts(exp, allocations);
        const youOweDebt = debts.find(
          (d) => d.debtorId === myId && d.creditorId === friendId
        );
        const theyOweDebt = debts.find(
          (d) => d.debtorId === friendId && d.creditorId === myId
        );

        if (!youOweDebt && !theyOweDebt) {
          return null;
        }

        if (youOweDebt && youOweDebt.remainingMinor > 0) {
          const { convertedMinor } = convertMinorAmount(
            youOweDebt.remainingMinor,
            exp.currency,
            preferredCurrency
          );
          totalYouOweMinor += convertedMinor;
        }

        if (theyOweDebt && theyOweDebt.remainingMinor > 0) {
          const { convertedMinor } = convertMinorAmount(
            theyOweDebt.remainingMinor,
            exp.currency,
            preferredCurrency
          );
          totalTheyOweYouMinor += convertedMinor;
        }

        return {
          ...exp,
          youOweMinor: youOweDebt?.availableToPayMinor ?? 0,
          youOweRemainingMinor: youOweDebt?.remainingMinor ?? 0,
          theyOweYouMinor: theyOweDebt?.availableToPayMinor ?? 0,
          theyOweYouRemainingMinor: theyOweDebt?.remainingMinor ?? 0,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    return ok({
      friendshipId: friendship._id.toString(),
      directGroupId: friendship.directGroupId?.toString(),
      currency: preferredCurrency,
      friend: {
        id: friendId,
        name: friendUser.name,
        username: friendUser.username,
        email: friendUser.email,
        avatar: friendUser.avatar,
      },
      summary: {
        totalYouOweMinor,
        totalTheyOweYouMinor,
        netBalanceMinor: totalTheyOweYouMinor - totalYouOweMinor,
      },
      sharedGroups: groups.map((g) => ({
        id: g._id.toString(),
        name: g.name,
        isDirect: Boolean(g.isDirect),
        defaultCurrency: g.defaultCurrency,
      })),
      expenses: sharedExpenses,
      settlements,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
