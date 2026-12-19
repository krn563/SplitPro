import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Friendship } from '@/models/Friendship';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { User } from '@/models/User';
import { createNotification } from '@/services/notification.service';

const respondSchema = z.object({
  action: z.enum(['accept', 'decline']),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ friendshipId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { friendshipId } = await context.params;
    const { action } = respondSchema.parse(await request.json());

    await connectDB();

    const friendship = await Friendship.findById(friendshipId);
    if (!friendship || friendship.status !== 'pending') {
      return notFound('Pending friend request not found');
    }

    if (friendship.recipientId.toString() !== user._id.toString()) {
      return badRequest('Only the recipient can respond to this friend request');
    }

    if (action === 'decline') {
      friendship.status = 'declined';
      await friendship.save();
      return ok({ status: 'declined' });
    }

    const requester = await User.findById(friendship.requesterId).lean();
    if (!requester) return notFound('Requester not found');

    // Create a direct 1-on-1 ledger group if not already created
    let directGroupId = friendship.directGroupId;
    if (!directGroupId) {
      const group = await Group.create({
        name: `${requester.name} & ${user.name}`,
        description: 'Direct 1-on-1 friend expense ledger',
        category: 'friend',
        isDirect: true,
        ownerId: friendship.requesterId,
        defaultCurrency: requester.preferredCurrency ?? user.preferredCurrency ?? 'INR',
        privacy: 'private',
      });

      await GroupMember.create([
        { groupId: group._id, userId: friendship.requesterId, role: 'owner', status: 'active' },
        { groupId: group._id, userId: user._id, role: 'admin', status: 'active' },
      ]);

      directGroupId = group._id;
    }

    friendship.status = 'accepted';
    friendship.directGroupId = directGroupId;
    await friendship.save();

    await createNotification({
      userId: friendship.requesterId,
      type: 'friend_accepted',
      title: 'Friend request accepted',
      message: `${user.name} accepted your friend request. You can now split expenses directly!`,
      entityType: 'friendship',
      entityId: friendship._id,
      groupId: directGroupId,
    });

    return ok({
      status: 'accepted',
      directGroupId: directGroupId.toString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
