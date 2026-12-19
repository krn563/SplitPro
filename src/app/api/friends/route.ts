import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, conflict, created, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Friendship } from '@/models/Friendship';
import { User } from '@/models/User';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { Group } from '@/models/Group';
import { computeGroupNetBalances } from '@/services/balance.service';
import { createNotification } from '@/services/notification.service';

const addFriendSchema = z.object({
  identifier: z.string().trim().min(1),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();
    const myId = user._id.toString();

    const friendships = await Friendship.find({
      $or: [{ requesterId: user._id }, { recipientId: user._id }],
      status: { $in: ['accepted', 'pending'] },
    })
      .sort({ updatedAt: -1 })
      .populate('requesterId', 'name username email avatar preferredCurrency')
      .populate('recipientId', 'name username email avatar preferredCurrency')
      .lean();

    const accepted = friendships.filter((f) => f.status === 'accepted' && f.directGroupId);
    const directGroupIds = accepted.map((f) => f.directGroupId!);

    const [directGroups, expenses, allocations] = await Promise.all([
      Group.find({ _id: { $in: directGroupIds } }).lean(),
      Expense.find({ groupId: { $in: directGroupIds }, status: 'active' }).lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: directGroupIds },
        status: 'confirmed',
      }).lean(),
    ]);

    const groupMap = new Map(directGroups.map((g) => [g._id.toString(), g]));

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
      const gid = f.directGroupId!.toString();
      const group = groupMap.get(gid);
      const currency = group?.defaultCurrency ?? user.preferredCurrency;

      const gExpenses = expenses.filter((e) => e.groupId.toString() === gid);
      const gAllocations = allocations.filter((a) => a.groupId.toString() === gid);
      const netMap = computeGroupNetBalances(gExpenses, gAllocations, currency);

      return {
        friendshipId: f._id.toString(),
        directGroupId: gid,
        currency,
        myBalanceMinor: netMap.get(myId) ?? 0,
        expenseCount: gExpenses.length,
        friend: {
          id: friendUser._id.toString(),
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

    return ok({ friends, incomingRequests, outgoingRequests });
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
