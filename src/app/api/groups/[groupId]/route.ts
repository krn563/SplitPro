import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { updateGroupSchema } from '@/lib/validation/schemas';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { logActivity } from '@/services/notification.service';

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    const membership = await requireGroupMembership(groupId, user._id.toString());

    const group = await Group.findById(groupId).lean();
    if (!group) return notFound('Group not found');

    const members = await GroupMember.find({ groupId, status: 'active' })
      .populate('userId', 'name username email avatar preferredCurrency')
      .lean();

    return ok({
      group: { ...group, id: group._id.toString(), myRole: membership.role },
      members,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString(), ['owner', 'admin']);

    const input = updateGroupSchema.parse(await request.json());
    const group = await Group.findById(groupId);
    if (!group) return notFound('Group not found');

    if (input.name !== undefined) group.name = input.name;
    if (input.description !== undefined) group.description = input.description;
    if (input.category !== undefined) group.category = input.category;
    if (input.defaultCurrency !== undefined) group.defaultCurrency = input.defaultCurrency;
    if (input.privacy !== undefined) group.privacy = input.privacy;
    if (input.archived !== undefined) {
      group.archived = input.archived;
      group.archivedAt = input.archived ? new Date() : undefined;
    }
    if (input.settings) {
      Object.assign(group.settings, input.settings);
    }

    await group.save();

    await logActivity({
      actorId: user._id,
      groupId: group._id,
      entityType: 'group',
      entityId: group._id,
      action: 'group_updated',
      summary: `Updated group settings for "${group.name}"`,
    });

    return ok({ group });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString(), ['owner']);

    const group = await Group.findByIdAndUpdate(
      groupId,
      { $set: { archived: true, archivedAt: new Date() } },
      { new: true }
    );
    if (!group) return notFound('Group not found');

    await logActivity({
      actorId: user._id,
      groupId: group._id,
      entityType: 'group',
      entityId: group._id,
      action: 'group_archived',
      summary: `Archived group "${group.name}"`,
    });

    return ok({ archived: true });
  } catch (err) {
    return handleApiError(err);
  }
}
