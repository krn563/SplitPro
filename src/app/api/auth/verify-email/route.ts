import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, ok } from '@/lib/api/response';
import { hashToken } from '@/lib/auth/session';
import { AuthToken } from '@/models/AuthToken';
import { User } from '@/models/User';

const verifySchema = z.object({
  token: z.string().min(10),
});

export async function POST(request: Request) {
  try {
    const { token } = verifySchema.parse(await request.json());
    await connectDB();

    const tokenDoc = await AuthToken.findOne({
      tokenHash: hashToken(token),
      type: 'email_verification',
      usedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return badRequest('Invalid or expired verification token', undefined, 'INVALID_TOKEN');
    }

    await User.updateOne({ _id: tokenDoc.userId }, { $set: { emailVerified: true } });
    tokenDoc.usedAt = new Date();
    await tokenDoc.save();

    return ok({ verified: true });
  } catch (err) {
    return handleApiError(err);
  }
}
