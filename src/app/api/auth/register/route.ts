import { connectDB } from '@/lib/db/connection';
import {
  conflict,
  created,
  handleApiError,
  tooManyRequests,
} from '@/lib/api/response';
import { checkRateLimit, getClientIp } from '@/lib/api/rate-limit';
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  setSessionCookie,
  signSessionToken,
} from '@/lib/auth/session';
import { registerSchema } from '@/lib/validation/schemas';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { AuthToken } from '@/models/AuthToken';
import { acceptInviteTokenForUser } from '@/services/invitation.service';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`register:${ip}`, 15, 60_000);
    if (!rl.allowed) return tooManyRequests();

    const body = await request.json();
    const input = registerSchema.parse(body);

    await connectDB();

    const existingEmail = await User.findOne({ email: input.email }).lean();
    if (existingEmail) {
      return conflict('An account with this email already exists');
    }

    const existingUsername = await User.findOne({ username: input.username }).lean();
    if (existingUsername) {
      return conflict('This username is already taken');
    }

    const passwordHash = await hashPassword(input.password);
    const user = await User.create({
      name: input.name,
      username: input.username,
      email: input.email,
      passwordHash,
      preferredCurrency: input.preferredCurrency ?? 'INR',
      emailVerified: false,
    });

    // Generate email verification token
    const rawVerifyToken = generateSecureToken(24);
    await AuthToken.create({
      userId: user._id,
      type: 'email_verification',
      tokenHash: hashToken(rawVerifyToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    // Create initial session
    const tokenId = generateSecureToken(16);
    await Session.create({
      userId: user._id,
      tokenId,
      userAgent: request.headers.get('user-agent') ?? undefined,
      ipAddress: ip,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const jwt = await signSessionToken({
      userId: user._id.toString(),
      sessionId: tokenId,
      role: user.role,
      email: user.email,
    });
    await setSessionCookie(jwt, false);

    const inviteToken =
      typeof body?.inviteToken === 'string' ? body.inviteToken.trim() : '';
    const joinedGroupId = inviteToken
      ? await acceptInviteTokenForUser(inviteToken, user)
      : null;

    return created({
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        preferredCurrency: user.preferredCurrency,
        role: user.role,
        emailVerified: user.emailVerified,
      },
      joinedGroupId,
      // Returned in dev/test only when EMAIL_PROVIDER=console
      ...(process.env.EMAIL_PROVIDER !== 'smtp' ? { verificationToken: rawVerifyToken } : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
