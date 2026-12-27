import { connectDB } from '@/lib/db/connection';

export const dynamic = 'force-dynamic';
import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { Friendship } from '@/models/Friendship';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import {
  computeExpensePairwiseDebts,
  computeGroupNetBalances,
  simplifyDebts,
} from '@/services/balance.service';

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
      .populate('requesterId', 'name username email avatar preferredCurrency upiId')
      .populate('recipientId', 'name username email avatar preferredCurrency upiId')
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
      GroupMember.find({ userId: user._id, status: 'active' }).select('groupId').lean(),
      GroupMember.find({ userId: friendId, status: 'active' }).select('groupId').lean(),
    ]);

    const friendGroupSet = new Set(friendMemberships.map((m) => m.groupId.toString()));
    const sharedGroupIds = myMemberships
      .map((m) => m.groupId)
      .filter((gid) => friendGroupSet.has(gid.toString()));

    const groups = await Group.find({ _id: { $in: sharedGroupIds }, archived: false })
      .select('_id name isDirect defaultCurrency')
      .lean();
    const activeGroupIds = groups.map((g) => g._id);

    const [allGroupExpenses, allocations, settlements] = await Promise.all([
      Expense.find({
        groupId: { $in: activeGroupIds },
        status: 'active',
        approvalStatus: { $ne: 'pending_acceptance' },
      })
        .select('-history -items -notes -description -receiptReferences')
        .sort({ expenseDate: -1, createdAt: -1 })
        .populate('groupId', 'name isDirect defaultCurrency')
        .populate('createdBy', 'name username')
        .populate('payerAllocations.userId', 'name username')
        .populate('participantAllocations.userId', 'name username')
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: activeGroupIds },
        status: { $in: ['confirmed', 'pending'] },
      })
        .select('expenseId groupId payerId recipientId amountMinor status')
        .lean(),
      SettlementTransaction.find({
        groupId: { $in: activeGroupIds },
        $or: [
          { payerId: user._id, recipientId: friendId },
          { payerId: friendId, recipientId: user._id },
        ],
      })
        .select('payerId recipientId groupId totalAmountMinor currency transactionType status paymentMethod paymentDate allocations')
        .sort({ paymentDate: -1, createdAt: -1 })
        .populate('payerId', 'name username')
        .populate('recipientId', 'name username')
        .populate('groupId', 'name isDirect')
        .populate('allocations.expenseId', 'title')
        .lean(),
    ]);

    const confirmedAllocations = allocations.filter((a) => a.status === 'confirmed');
    const preferredCurrency = user.preferredCurrency;
    let totalYouOweMinor = 0;
    let totalTheyOweYouMinor = 0;

    // Pairwise per-expense debts between user and friend (restored)
    const sharedExpenses = allGroupExpenses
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
          totalYouOweMinor += convertMinorAmount(
            youOweDebt.remainingMinor,
            exp.currency,
            preferredCurrency
          ).convertedMinor;
        }

        if (theyOweDebt && theyOweDebt.remainingMinor > 0) {
          totalTheyOweYouMinor += convertMinorAmount(
            theyOweDebt.remainingMinor,
            exp.currency,
            preferredCurrency
          ).convertedMinor;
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

    // Also include group-level simplified transfers so any indirect group debt is visible
    const groupBreakdown = groups.map((g) => {
      const gid = g._id.toString();
      const gExps = allGroupExpenses.filter((e) => {
        const egid =
          typeof e.groupId === 'object' && '_id' in e.groupId
            ? (e.groupId as { _id: { toString(): string } })._id.toString()
            : String(e.groupId);
        return egid === gid;
      });
      const gAllocs = confirmedAllocations.filter((a) => a.groupId.toString() === gid);
      const netMap = computeGroupNetBalances(gExps, gAllocs, g.defaultCurrency);
      const transfers = simplifyDebts(netMap, g.defaultCurrency);

      let simplifiedNetMinor = 0;
      for (const t of transfers) {
        if (t.fromUserId === myId && t.toUserId === friendId) {
          simplifiedNetMinor -= t.amountMinor;
        } else if (t.fromUserId === friendId && t.toUserId === myId) {
          simplifiedNetMinor += t.amountMinor;
        }
      }

      const pairwiseNetMinor = sharedExpenses
        .filter((e) => {
          const egid =
            typeof e.groupId === 'object' && '_id' in e.groupId
              ? (e.groupId as { _id: { toString(): string } })._id.toString()
              : String(e.groupId);
          return egid === gid;
        })
        .reduce((s, e) => s + (e.theyOweYouRemainingMinor - e.youOweRemainingMinor), 0);

      return {
        id: gid,
        name: g.name,
        isDirect: Boolean(g.isDirect),
        defaultCurrency: g.defaultCurrency,
        netMinor: pairwiseNetMinor,
        simplifiedNetMinor,
      };
    });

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
        upiId: (friendUser as { upiId?: string }).upiId,
      },
      summary: {
        totalYouOweMinor,
        totalTheyOweYouMinor,
        netBalanceMinor: totalTheyOweYouMinor - totalYouOweMinor,
      },
      sharedGroups: groupBreakdown,
      expenses: sharedExpenses,
      settlements,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
