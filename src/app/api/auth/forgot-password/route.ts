import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok, tooManyRequests } from '@/lib/api/response';
import { checkRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { generateSecureToken, hashToken } from '@/lib/auth/session';
import { sendEmail } from '@/lib/email';
import { User } from '@/models/User';
import { AuthToken } from '@/models/AuthToken';

const forgotSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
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
      // Do not leak whether the email exists
      return ok({ sent: true });
    }

    const rawToken = generateSecureToken(24);
    await AuthToken.create({
      userId: user._id,
      type: 'password_reset',
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
    });

    const originHeader = request.headers.get('origin');
    const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
    const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
    const requestOrigin =
      originHeader && /^https?:\/\//i.test(originHeader)
        ? originHeader
        : forwardedHost
          ? `${forwardedProto}://${forwardedHost}`
          : null;

    const appUrl =
      requestOrigin ||
      process.env.URL ||
      process.env.APP_URL ||
      'http://localhost:3000';
    const resetUrl = `${appUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;

    await sendEmail({
      to: user.email,
      subject: 'Reset your SplitPro password',
      text: `Hi ${user.name},\n\nUse the link below to reset your SplitPro password (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      html: `<p>Hi ${user.name},</p><p>Click the link below to reset your SplitPro password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
    });

    return ok({
      sent: true,
      ...(process.env.NODE_ENV !== 'production' ? { resetToken: rawToken, resetUrl } : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
