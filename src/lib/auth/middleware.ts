import { connectDB } from '@/lib/db/connection';
import { getSessionFromCookies } from '@/lib/auth/session';
import { AppError } from '@/lib/api/response';
import { User, type IUser } from '@/models/User';
import { Session } from '@/models/Session';
import { GroupMember, type IGroupMember } from '@/models/GroupMember';
import type { GroupRole } from '@/types';

export interface AuthContext {
  user: IUser;
  sessionId: string;
}

export async function requireUser(): Promise<AuthContext> {
  const payload = await getSessionFromCookies();
  if (!payload) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  await connectDB();

  const [session, user] = await Promise.all([
    Session.findOne({
      tokenId: payload.sessionId,
      userId: payload.userId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    })
      .select('_id')
      .lean(),
    User.findById(payload.userId).select('-passwordHash'),
  ]);

  if (!session) {
    throw new AppError('Session expired or revoked', 401, 'SESSION_INVALID');
  }

  if (!user || user.accountStatus !== 'active') {
    throw new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE');
  }

  return { user, sessionId: payload.sessionId };
}

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireUser();
  if (ctx.user.role !== 'admin') {
    throw new AppError('Administrator access required', 403, 'ADMIN_REQUIRED');
  }
  return ctx;
}

export async function requireGroupMembership(
  groupId: string,
  userId: string,
  allowedRoles?: GroupRole[]
): Promise<IGroupMember> {
  await connectDB();
  const membership = (await GroupMember.findOne({
    groupId,
    userId,
    status: 'active',
  })
    .select('_id groupId userId role status')
    .lean()) as IGroupMember | null;

  if (!membership) {
    throw new AppError('You are not an active member of this group', 403, 'NOT_GROUP_MEMBER');
  }

  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new AppError(
      `Requires one of the following roles: ${allowedRoles.join(', ')}`,
      403,
      'INSUFFICIENT_GROUP_ROLE'
    );
  }

  return membership;
}
