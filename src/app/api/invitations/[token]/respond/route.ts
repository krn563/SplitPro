import mongoose from 'mongoose';
import { z } from 'zod';
import { badRequest, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { hashToken } from '@/lib/auth/session';
import { Invitation } from '@/models/Invitation';
import { GroupMember } from '@/models/GroupMember';
import { Group } from '@/models/Group';
import { createNotification, logActivity } from '@/services/notification.service';

const respondSchema = z.object({
  action: z.enum(['accept', 'decline']),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { user } = await requireUser();
    const { token } = await context.params;
    const { action } = respondSchema.parse(await request.json());

    const isObjectId = mongoose.Types.ObjectId.isValid(token);
    const invitation = await Invitation.findOne({
      status: 'pending',
      expiresAt: { $gt: new Date() },
      ...(isObjectId
        ? {
            $or: [{ _id: token }, { tokenHash: hashToken(token) }],
          }
        : { tokenHash: hashToken(token) }),
    });

    if (!invitation) {
      return notFound('Invitation not found or expired');
    }

    const matchesEmail =
      invitation.invitedEmail &&
      invitation.invitedEmail.toLowerCase() === user.email.toLowerCase();
    const matchesUserId =
      invitation.invitedUserId &&
      invitation.invitedUserId.toString() === user._id.toString();

    if ((invitation.invitedEmail || invitation.invitedUserId) && !matchesEmail && !matchesUserId) {
      return badRequest('This invitation was sent to a different user');
    }

    if (action === 'decline') {
      invitation.status = 'declined';
      await invitation.save();
      return ok({ status: 'declined' });
    }

    if (invitation.invitedEmail || invitation.invitedUserId) {
      invitation.status = 'accepted';
      invitation.invitedUserId = user._id;
      await invitation.save();
    }

    await GroupMember.findOneAndUpdate(
      { groupId: invitation.groupId, userId: user._id },
      {
        $set: {
          role: invitation.role,
          status: 'active',
          joinedAt: new Date(),
          invitedBy: invitation.invitedBy,
        },
      },
      { upsert: true, new: true }
    );

    const group = await Group.findById(invitation.groupId).lean();

    await logActivity({
      actorId: user._id,
      groupId: invitation.groupId,
      entityType: 'member',
      entityId: user._id,
      action: 'invitation_accepted',
      summary: `${user.name} joined ${group?.name ?? 'the group'}`,
    });

    await createNotification({
      userId: invitation.invitedBy,
      type: 'invitation_accepted',
      title: 'Invitation accepted',
      message: `${user.name} accepted your invitation to join ${group?.name ?? 'the group'}.`,
      entityType: 'group',
      entityId: invitation.groupId,
      groupId: invitation.groupId,
    });

    return ok({ status: 'accepted', groupId: invitation.groupId.toString() });
  } catch (err) {
    return handleApiError(err);
  }
}
