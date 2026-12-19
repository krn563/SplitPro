import { z } from 'zod';
import { badRequest, handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { hashPassword, verifyPassword } from '@/lib/auth/session';
import { User } from '@/models/User';
import { Session } from '@/models/Session';

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(8)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
});

export async function PATCH(request: Request) {
  try {
    const { user, sessionId } = await requireUser();
    const { currentPassword, newPassword } = changePasswordSchema.parse(await request.json());

    const fullUser = await User.findById(user._id).select('+passwordHash');
    if (!fullUser) return badRequest('User not found');

    const valid = await verifyPassword(currentPassword, fullUser.passwordHash);
    if (!valid) {
      return badRequest('Current password is incorrect', undefined, 'INVALID_PASSWORD');
    }

    fullUser.passwordHash = await hashPassword(newPassword);
    await fullUser.save();

    // Revoke other sessions
    await Session.updateMany(
      { userId: user._id, tokenId: { $ne: sessionId }, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );

    return ok({ passwordUpdated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
