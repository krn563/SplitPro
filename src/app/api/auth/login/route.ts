import { connectDB } from '@/lib/db/connection';
import {
  forbidden,
  handleApiError,
  ok,
  tooManyRequests,
  unauthorized,
} from '@/lib/api/response';
import { checkRateLimit, getClientIp } from '@/lib/api/rate-limit';
import {
  generateSecureToken,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth/session';
import { loginSchema } from '@/lib/validation/schemas';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { acceptInviteTokenForUser } from '@/services/invitation.service';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`login:${ip}`, 20, 60_000);
    if (!rl.allowed) return tooManyRequests();

    const body = await request.json();
    const input = loginSchema.parse(body);

    await connectDB();

    const user = await User.findOne({ email: input.email }).select('+passwordHash');
    if (!user) {
      return unauthorized('Invalid email or password');
    }

    if (user.accountStatus !== 'active') {
      return forbidden('Your account is currently suspended or deleted');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      return unauthorized('Invalid email or password');
    }

    const rememberMe = Boolean(input.rememberMe);
    const tokenId = generateSecureToken(16);
    const maxAgeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;

    const [, jwt] = await Promise.all([
      Session.create({
        userId: user._id,
        tokenId,
        userAgent: request.headers.get('user-agent') ?? undefined,
        ipAddress: ip,
        expiresAt: new Date(Date.now() + maxAgeMs),
      }),
      signSessionToken(
        {
          userId: user._id.toString(),
          sessionId: tokenId,
          role: user.role,
          email: user.email,
        },
        rememberMe
      ),
    ]);

    await setSessionCookie(jwt, rememberMe);

    const inviteToken =
      typeof body?.inviteToken === 'string' ? body.inviteToken.trim() : '';
    const joinedGroupId = inviteToken
      ? await acceptInviteTokenForUser(inviteToken, user)
      : null;

    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        preferredCurrency: user.preferredCurrency,
        role: user.role,
        preferences: user.preferences,
      },
      joinedGroupId,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
