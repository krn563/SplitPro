import { hashToken } from '@/lib/auth/session';
import { Invitation } from '@/models/Invitation';
import { GroupMember } from '@/models/GroupMember';
import { Group } from '@/models/Group';
import { createNotification, logActivity } from '@/services/notification.service';
import type { IUser } from '@/models/User';

/**
 * Accepts a pending shareable or email invitation token on behalf of a user
 * and adds them as an active member of the group.
 * Returns the joined groupId if valid, or null if the token is invalid/expired.
 */
export async function acceptInviteTokenForUser(
  rawToken: string,
  user: IUser
): Promise<string | null> {
  if (!rawToken || rawToken.length < 10) return null;

  const invitation = await Invitation.findOne({
    tokenHash: hashToken(rawToken),
    status: 'pending',
    expiresAt: { $gt: new Date() },
  });

  if (!invitation) return null;

  if (
    invitation.invitedEmail &&
    invitation.invitedEmail.toLowerCase() !== user.email.toLowerCase()
  ) {
    return null;
  }

  // Shareable link invitations (without a specific invitedEmail) can be reused by multiple
  // signups until expiration, OR if tied to an email, marked accepted once used.
  if (invitation.invitedEmail) {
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
    summary: `${user.name} joined ${group?.name ?? 'the group'} via invite link`,
  });

  await createNotification({
    userId: invitation.invitedBy,
    type: 'invitation_accepted',
    title: 'Member joined via invite link',
    message: `${user.name} joined "${group?.name ?? 'the group'}" using your share link.`,
    entityType: 'group',
    entityId: invitation.groupId,
    groupId: invitation.groupId,
  });

  return invitation.groupId.toString();
}
