import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';

export const dynamic = 'force-dynamic';
import { badRequest, conflict, created, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { Friendship } from '@/models/Friendship';
import { GroupMember } from '@/models/GroupMember';
import { User } from '@/models/User';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { Group } from '@/models/Group';
import { computeExpensePairwiseDebts } from '@/services/balance.service';
import { syncGroupCoMembersAsFriends } from '@/services/friend-sync.service';
import { createNotification } from '@/services/notification.service';

const addFriendSchema = z.object({
  identifier: z.string().trim().min(1),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();
    const myId = user._id.toString();

    await syncGroupCoMembersAsFriends(myId);

    const [friendships, pendingDirectExpenses] = await Promise.all([
      Friendship.find({
        $or: [{ requesterId: user._id }, { recipientId: user._id }],
        status: { $in: ['accepted', 'pending'] },
      })
        .sort({ updatedAt: -1 })
        .populate('requesterId', 'name username email avatar preferredCurrency')
        .populate('recipientId', 'name username email avatar preferredCurrency')
        .lean(),
      Expense.find({
        pendingRecipientId: user._id,
        approvalStatus: 'pending_acceptance',
        status: 'active',
      })
        .sort({ createdAt: -1 })
        .populate('createdBy', 'name username email')
        .lean(),
    ]);

    const accepted = friendships.filter((f) => f.status === 'accepted' && f.directGroupId);
    const friendIds = accepted.map((f) => {
      const reqId = (f.requesterId as unknown as { _id: { toString(): string } })._id.toString();
      const recId = (f.recipientId as unknown as { _id: { toString(): string } })._id.toString();
      return reqId === myId ? recId : reqId;
    });

    const [myMemberships, friendMemberships] = await Promise.all([
      GroupMember.find({ userId: user._id, status: 'active' }).lean(),
      GroupMember.find({ userId: { $in: friendIds }, status: 'active' }).lean(),
    ]);

    const myGroupSet = new Set(myMemberships.map((m) => m.groupId.toString()));
    const sharedGroupIdsSet = new Set<string>();
    const groupsByFriend = new Map<string, Set<string>>();

    for (const fm of friendMemberships) {
      const gid = fm.groupId.toString();
      if (!myGroupSet.has(gid)) continue;
      sharedGroupIdsSet.add(gid);
      const fid = fm.userId.toString();
      const set = groupsByFriend.get(fid) ?? new Set<string>();
      set.add(gid);
      groupsByFriend.set(fid, set);
    }

    const activeGroups = await Group.find({
      _id: { $in: Array.from(sharedGroupIdsSet) },
      archived: false,
    })
      .select('_id')
      .lean();
    const allSharedGroupIds = activeGroups.map((g) => g._id);
    const activeGroupSet = new Set(allSharedGroupIds.map((id) => id.toString()));

    const [expenses, allocations] = await Promise.all([
      Expense.find({ groupId: { $in: allSharedGroupIds }, status: 'active' })
        .select('_id groupId totalAmountMinor currency payerAllocations participantAllocations')
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: allSharedGroupIds },
        status: { $in: ['confirmed', 'pending'] },
      })
        .select('expenseId groupId payerId recipientId amountMinor status')
        .lean(),
    ]);

    const friends = accepted.map((f) => {
      const reqUser = f.requesterId as unknown as {
        _id: { toString(): string };
        name: string;
        username: string;
        email: string;
        avatar?: string;
        preferredCurrency: string;
      };
      const recUser = f.recipientId as unknown as typeof reqUser;
      const friendUser = reqUser._id.toString() === myId ? recUser : reqUser;
      const fid = friendUser._id.toString();
      const sharedSet = groupsByFriend.get(fid) ?? new Set<string>();
      const currency = user.preferredCurrency;

      let youOwe = 0;
      let theyOweYou = 0;
      let sharedCount = 0;

      for (const exp of expenses) {
        const expGid = exp.groupId.toString();
        if (!sharedSet.has(expGid) || !activeGroupSet.has(expGid)) continue;
        const debts = computeExpensePairwiseDebts(exp, allocations);
        const dYou = debts.find((d) => d.debtorId === myId && d.creditorId === fid);
        const dThey = debts.find((d) => d.debtorId === fid && d.creditorId === myId);
        if (dYou || dThey) sharedCount += 1;

        if (dYou && dYou.remainingMinor > 0) {
          youOwe += convertMinorAmount(dYou.remainingMinor, exp.currency, currency).convertedMinor;
        }
        if (dThey && dThey.remainingMinor > 0) {
          theyOweYou += convertMinorAmount(dThey.remainingMinor, exp.currency, currency).convertedMinor;
        }
      }

      return {
        friendshipId: f._id.toString(),
        directGroupId: f.directGroupId!.toString(),
        currency,
        myBalanceMinor: theyOweYou - youOwe,
        expenseCount: sharedCount,
        friend: {
          id: fid,
          name: friendUser.name,
          username: friendUser.username,
          email: friendUser.email,
          avatar: friendUser.avatar,
        },
      };
    });

    const incomingRequests = friendships
      .filter(
        (f) =>
          f.status === 'pending' &&
          (f.recipientId as unknown as { _id: { toString(): string } })._id.toString() === myId
      )
      .map((f) => ({
        friendshipId: f._id.toString(),
        requester: f.requesterId,
        createdAt: f.createdAt,
      }));

    const outgoingRequests = friendships
      .filter(
        (f) =>
          f.status === 'pending' &&
          (f.requesterId as unknown as { _id: { toString(): string } })._id.toString() === myId
      )
      .map((f) => ({
        friendshipId: f._id.toString(),
        recipient: f.recipientId,
        createdAt: f.createdAt,
      }));

    return ok({ friends, incomingRequests, outgoingRequests, pendingDirectExpenses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const { identifier } = addFriendSchema.parse(await request.json());
    await connectDB();

    const lower = identifier.toLowerCase();
    const target = await User.findOne({
      $or: [{ email: lower }, { username: lower }],
      accountStatus: 'active',
    });

    if (!target) {
      return notFound('No active SplitPro user found with that email or username');
    }
    if (target._id.toString() === user._id.toString()) {
      return badRequest('You cannot add yourself as a friend');
    }

    const existing = await Friendship.findOne({
      $or: [
        { requesterId: user._id, recipientId: target._id },
        { requesterId: target._id, recipientId: user._id },
      ],
    });

    if (existing) {
      if (existing.status === 'accepted') {
        return conflict('You are already friends with this user');
      }
      if (existing.status === 'pending') {
        return conflict('A friend request is already pending with this user');
      }
      existing.requesterId = user._id;
      existing.recipientId = target._id;
      existing.status = 'pending';
      await existing.save();

      await createNotification({
        userId: target._id,
        type: 'friend_request',
        title: 'Friend request',
        message: `${user.name} (@${user.username}) sent you a friend request.`,
        entityType: 'friendship',
        entityId: existing._id,
      });

      return created({ friendship: existing });
    }

    const friendship = await Friendship.create({
      requesterId: user._id,
      recipientId: target._id,
      status: 'pending',
    });

    await createNotification({
      userId: target._id,
      type: 'friend_request',
      title: 'Friend request',
      message: `${user.name} (@${user.username}) sent you a friend request.`,
      entityType: 'friendship',
      entityId: friendship._id,
    });

    return created({ friendship });
  } catch (err) {
    return handleApiError(err);
  }
}
