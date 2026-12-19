import { z } from 'zod';
import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireAdmin } from '@/lib/auth/middleware';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { logAudit } from '@/services/notification.service';

const adminUserUpdateSchema = z.object({
  accountStatus: z.enum(['active', 'suspended']).optional(),
  role: z.enum(['user', 'admin']).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const { user: adminUser } = await requireAdmin();
    const { userId } = await context.params;
    const input = adminUserUpdateSchema.parse(await request.json());

    const target = await User.findByIdAndUpdate(userId, { $set: input }, { new: true });
    if (!target) return notFound('User not found');

    if (input.accountStatus === 'suspended') {
      await Session.updateMany(
        { userId: target._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } }
      );
    }

    await logAudit({
      actorId: adminUser._id,
      action: 'admin_user_updated',
      entityType: 'User',
      entityId: target._id,
      changes: input,
    });

    return ok({ user: target });
  } catch (err) {
    return handleApiError(err);
  }
}
