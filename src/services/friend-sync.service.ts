import mongoose from 'mongoose';
import { Friendship, type IFriendship } from '@/models/Friendship';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { User } from '@/models/User';
import type { CurrencyCode } from '@/types';

/**
 * Ensures an accepted Friendship + 1-on-1 directGroupId exists between two users.
 */
export async function ensureDirectFriendship(
  userIdA: string | mongoose.Types.ObjectId,
  userIdB: string | mongoose.Types.ObjectId,
  currency: CurrencyCode = 'INR'
): Promise<IFriendship> {
  const a = userIdA.toString();
  const b = userIdB.toString();

  let friendship = await Friendship.findOne({
    $or: [
      { requesterId: a, recipientId: b },
      { requesterId: b, recipientId: a },
    ],
  });

  if (friendship && friendship.status === 'accepted' && friendship.directGroupId) {
    return friendship;
  }

  const [userA, userB] = await Promise.all([
    User.findById(a).select('name preferredCurrency').lean(),
    User.findById(b).select('name preferredCurrency').lean(),
  ]);

  let directGroupId = friendship?.directGroupId;
  if (!directGroupId) {
    const group = await Group.create({
      name: `${userA?.name ?? 'User'} & ${userB?.name ?? 'Friend'}`,
      description: 'Direct 1-on-1 friend expense ledger',
      category: 'friend',
      isDirect: true,
      ownerId: a,
      defaultCurrency: userA?.preferredCurrency ?? currency,
      privacy: 'private',
    });

    await GroupMember.create([
      { groupId: group._id, userId: a, role: 'owner', status: 'active' },
      { groupId: group._id, userId: b, role: 'admin', status: 'active' },
    ]);

    directGroupId = group._id;
  }

  if (friendship) {
    friendship.status = 'accepted';
    friendship.directGroupId = directGroupId;
    await friendship.save();
    return friendship;
  }

  friendship = await Friendship.create({
    requesterId: a,
    recipientId: b,
    status: 'accepted',
    directGroupId,
  });

  return friendship;
}

const friendSyncCache = new Map<string, number>();
const FRIEND_SYNC_TTL_MS = 5 * 60 * 1000;

/**
 * Automatically ensures every active co-member in any non-direct group
 * shared with `userId` is also an accepted friend.
 */
export async function syncGroupCoMembersAsFriends(userId: string): Promise<void> {
  const lastSync = friendSyncCache.get(userId);
  if (lastSync && Date.now() - lastSync < FRIEND_SYNC_TTL_MS) {
    return;
  }
  friendSyncCache.set(userId, Date.now());
  const myMemberships = await GroupMember.find({
    userId,
    status: 'active',
  }).lean();

  if (myMemberships.length === 0) return;

  const myGroupIds = myMemberships.map((m) => m.groupId);
  const nonDirectGroups = await Group.find({
    _id: { $in: myGroupIds },
    isDirect: { $ne: true },
    archived: false,
  })
    .select('_id defaultCurrency')
    .lean();

  if (nonDirectGroups.length === 0) return;

  const coMembers = await GroupMember.find({
    groupId: { $in: nonDirectGroups.map((g) => g._id) },
    userId: { $ne: userId },
    status: 'active',
  })
    .select('userId')
    .lean();

  const coMemberIds = Array.from(new Set(coMembers.map((m) => m.userId.toString())));
  if (coMemberIds.length === 0) return;

  const existing = await Friendship.find({
    $or: [
      { requesterId: userId, recipientId: { $in: coMemberIds } },
      { requesterId: { $in: coMemberIds }, recipientId: userId },
    ],
    status: 'accepted',
    directGroupId: { $exists: true },
  }).lean();

  const alreadyFriends = new Set<string>();
  for (const f of existing) {
    const req = f.requesterId.toString();
    const rec = f.recipientId.toString();
    alreadyFriends.add(req === userId ? rec : req);
  }

  const missing = coMemberIds.filter((id) => !alreadyFriends.has(id));
  for (const otherId of missing) {
    await ensureDirectFriendship(userId, otherId);
  }
}
