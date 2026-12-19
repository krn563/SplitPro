import { z } from 'zod';
import { conflict, created, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { generateSecureToken, hashToken } from '@/lib/auth/session';
import { Invitation } from '@/models/Invitation';
import { Group } from '@/models/Group';
import { User } from '@/models/User';
import { createNotification } from '@/services/notification.service';

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
  role: z.enum(['admin', 'member']).default('member'),
  expiresInHours: z.number().int().min(1).max(720).default(168),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString());

    const invitations = await Invitation.find({ groupId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return ok({ invitations });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString(), ['owner', 'admin']);

    const group = await Group.findById(groupId).lean();
    if (!group) return notFound('Group not found');

    const input = inviteSchema.parse(await request.json());

    if (input.email) {
      const existingActive = await Invitation.findOne({
        groupId,
        invitedEmail: input.email,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      });
      if (existingActive) {
        return conflict('An active invitation already exists for this email');
      }
    }

    const rawToken = generateSecureToken(24);
    const invitedUser = input.email
      ? await User.findOne({ email: input.email, accountStatus: 'active' }).lean()
      : null;

    const invitation = await Invitation.create({
      groupId,
      invitedEmail: input.email,
      invitedUserId: invitedUser?._id,
      invitedBy: user._id,
      role: input.role,
      tokenHash: hashToken(rawToken),
      status: 'pending',
      expiresAt: new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000),
    });

    if (invitedUser) {
      await createNotification({
        userId: invitedUser._id,
        type: 'group_invitation',
        title: 'Group invitation',
        message: `${user.name} invited you to join "${group.name}".`,
        entityType: 'invitation',
        entityId: invitation._id,
        groupId: group._id,
      });
    }

    return created({
      invitation: {
        id: invitation._id.toString(),
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
      inviteToken: rawToken,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
