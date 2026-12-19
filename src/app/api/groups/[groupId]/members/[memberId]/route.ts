import { z } from 'zod';
import { badRequest, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { GroupMember } from '@/models/GroupMember';
import { logActivity } from '@/services/notification.service';

const updateMemberSchema = z.object({
  role: z.enum(['admin', 'member']),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ groupId: string; memberId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId, memberId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString(), ['owner', 'admin']);

    const { role } = updateMemberSchema.parse(await request.json());
    const target = await GroupMember.findOne({ groupId, userId: memberId, status: 'active' });
    if (!target) return notFound('Member not found');
    if (target.role === 'owner') {
      return badRequest('Cannot change the role of the group owner');
    }

    target.role = role;
    await target.save();

    await logActivity({
      actorId: user._id,
      groupId,
      entityType: 'member',
      entityId: target.userId,
      action: 'member_role_changed',
      summary: `Changed member role to ${role}`,
    });

    return ok({ member: target });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ groupId: string; memberId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId, memberId } = await context.params;
    const isSelf = user._id.toString() === memberId;

    if (!isSelf) {
      await requireGroupMembership(groupId, user._id.toString(), ['owner', 'admin']);
    } else {
      await requireGroupMembership(groupId, user._id.toString());
    }

    const target = await GroupMember.findOne({ groupId, userId: memberId, status: 'active' });
    if (!target) return notFound('Member not found');
    if (target.role === 'owner') {
      return badRequest('Group owner cannot leave or be removed without transferring ownership');
    }

    target.status = isSelf ? 'left' : 'removed';
    await target.save();

    await logActivity({
      actorId: user._id,
      groupId,
      entityType: 'member',
      entityId: target.userId,
      action: isSelf ? 'member_left' : 'member_removed',
      summary: isSelf ? 'Left the group' : 'Removed member from group',
    });

    return ok({ removed: true });
  } catch (err) {
    return handleApiError(err);
  }
}
