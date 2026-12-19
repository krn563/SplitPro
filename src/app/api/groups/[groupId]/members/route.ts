import { z } from 'zod';
import { badRequest, conflict, created, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { generateSecureToken, hashToken } from '@/lib/auth/session';
import { GroupMember } from '@/models/GroupMember';
import { Invitation } from '@/models/Invitation';
import { User } from '@/models/User';
import { Group } from '@/models/Group';
import { createNotification, logActivity } from '@/services/notification.service';

const addMemberSchema = z.object({
  identifier: z.string().trim().min(1), // email or username
  role: z.enum(['admin', 'member']).default('member'),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString());

    const [members, pendingInvitations] = await Promise.all([
      GroupMember.find({ groupId, status: 'active' })
        .populate('userId', 'name username email avatar preferredCurrency')
        .lean(),
      Invitation.find({
        groupId,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      })
        .populate('invitedUserId', 'name username email')
        .lean(),
    ]);

    return ok({ members, pendingInvitations });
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
    const myMembership = await requireGroupMembership(groupId, user._id.toString());
    const group = await Group.findById(groupId).lean();
    if (!group) return notFound('Group not found');

    if (myMembership.role === 'member' && !group.settings?.allowMembersToInvite) {
      return badRequest('Only admins or owners can invite members to this group');
    }

    const { identifier, role } = addMemberSchema.parse(await request.json());
    const lower = identifier.toLowerCase();
    const targetUser = await User.findOne({
      $or: [{ email: lower }, { username: lower }],
      accountStatus: 'active',
    });

    if (!targetUser) {
      return notFound('No active SplitPro user found with that email or username');
    }

    const existingMember = await GroupMember.findOne({
      groupId,
      userId: targetUser._id,
      status: 'active',
    });
    if (existingMember) {
      return badRequest('User is already an active member of this group');
    }

    const existingInvite = await Invitation.findOne({
      groupId,
      invitedUserId: targetUser._id,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (existingInvite) {
      return conflict('A pending invitation already exists for this user');
    }

    const rawToken = generateSecureToken(24);
    const invitation = await Invitation.create({
      groupId,
      invitedEmail: targetUser.email,
      invitedUserId: targetUser._id,
      invitedBy: user._id,
      role,
      tokenHash: hashToken(rawToken),
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await logActivity({
      actorId: user._id,
      groupId,
      entityType: 'member',
      entityId: targetUser._id,
      action: 'member_invited',
      summary: `Invited ${targetUser.name} to ${group.name}`,
    });

    await createNotification({
      userId: targetUser._id,
      type: 'group_invitation',
      title: 'Group invitation',
      message: `${user.name} invited you to join "${group.name}". Confirm or decline on your Groups page.`,
      entityType: 'invitation',
      entityId: invitation._id,
      groupId: group._id,
    });

    return created({
      invitation: {
        id: invitation._id.toString(),
        invitedUser: {
          id: targetUser._id.toString(),
          name: targetUser.name,
          username: targetUser.username,
        },
        status: invitation.status,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
