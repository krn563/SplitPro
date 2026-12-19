import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok, tooManyRequests } from '@/lib/api/response';
import { checkRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { generateSecureToken, hashToken } from '@/lib/auth/session';
import { User } from '@/models/User';
import { AuthToken } from '@/models/AuthToken';

const forgotSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`forgot:${ip}`, 10, 60_000);
    if (!rl.allowed) return tooManyRequests();

    const { email } = forgotSchema.parse(await request.json());
    await connectDB();

    const user = await User.findOne({ email, accountStatus: 'active' }).lean();
    if (!user) {
      // Do not leak email existence
      return ok({ sent: true });
    }

    const rawToken = generateSecureToken(24);
    await AuthToken.create({
      userId: user._id,
      type: 'password_reset',
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    return ok({
      sent: true,
      ...(process.env.NODE_ENV !== 'production' ? { resetToken: rawToken } : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
