import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { clearSessionCookie, getSessionFromCookies } from '@/lib/auth/session';
import { Session } from '@/models/Session';

export async function POST(request: Request) {
  try {
    const session = await getSessionFromCookies();
    let allDevices = false;

    try {
      const body = await request.json();
      allDevices = Boolean(body?.allDevices);
    } catch {
      // Optional body
    }

    if (session) {
      await connectDB();
      if (allDevices) {
        await Session.updateMany(
          { userId: session.userId, revokedAt: { $exists: false } },
          { $set: { revokedAt: new Date() } }
        );
      } else {
        await Session.updateOne(
          { tokenId: session.sessionId },
          { $set: { revokedAt: new Date() } }
        );
      }
    }

    await clearSessionCookie();
    return ok({ loggedOut: true, allDevices });
  } catch (err) {
    return handleApiError(err);
  }
}
