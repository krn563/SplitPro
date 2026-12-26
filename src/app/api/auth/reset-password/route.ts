import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, ok, tooManyRequests } from '@/lib/api/response';
import { checkRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { hashPassword, hashToken } from '@/lib/auth/session';
import { AuthToken } from '@/models/AuthToken';
import { User } from '@/models/User';
import { Session } from '@/models/Session';

const resetSchema = z.object({
  token: z.string().trim().min(10, 'Invalid reset token'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`reset:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return tooManyRequests('Too many reset attempts. Please try again shortly.');
    }
    const { token, newPassword } = resetSchema.parse(await request.json());
    await connectDB();

    const tokenDoc = await AuthToken.findOne({
      tokenHash: hashToken(token),
      type: 'password_reset',
      $or: [{ usedAt: { $exists: false } }, { usedAt: null }],
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return badRequest(
        'Invalid or expired password reset token. Please request a new one.',
        undefined,
        'INVALID_TOKEN'
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await User.updateOne({ _id: tokenDoc.userId }, { $set: { passwordHash } });

    // Mark this and any other pending reset tokens for this user as used
    await AuthToken.updateMany(
      {
        userId: tokenDoc.userId,
        type: 'password_reset',
        $or: [{ usedAt: { $exists: false } }, { usedAt: null }],
      },
      { $set: { usedAt: new Date() } }
    );

    // Invalidate all existing sessions on password reset
    await Session.updateMany(
      { userId: tokenDoc.userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );

    return ok({ reset: true });
  } catch (err) {
    return handleApiError(err);
  }
}
