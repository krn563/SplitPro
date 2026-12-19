import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, ok } from '@/lib/api/response';
import { hashPassword, hashToken } from '@/lib/auth/session';
import { AuthToken } from '@/models/AuthToken';
import { User } from '@/models/User';
import { Session } from '@/models/Session';

const resetSchema = z.object({
  token: z.string().min(10),
  newPassword: z
    .string()
    .min(8)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
});

export async function POST(request: Request) {
  try {
    const { token, newPassword } = resetSchema.parse(await request.json());
    await connectDB();

    const tokenDoc = await AuthToken.findOne({
      tokenHash: hashToken(token),
      type: 'password_reset',
      usedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return badRequest('Invalid or expired password reset token', undefined, 'INVALID_TOKEN');
    }

    const passwordHash = await hashPassword(newPassword);
    await User.updateOne({ _id: tokenDoc.userId }, { $set: { passwordHash } });
    tokenDoc.usedAt = new Date();
    await tokenDoc.save();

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
