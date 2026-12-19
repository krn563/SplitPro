import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Notification } from '@/models/Notification';

export async function POST() {
  try {
    const { user } = await requireUser();
    await Notification.updateMany(
      { userId: user._id, readAt: { $exists: false } },
      { $set: { readAt: new Date() } }
    );
    return ok({ markedAllRead: true });
  } catch (err) {
    return handleApiError(err);
  }
}
