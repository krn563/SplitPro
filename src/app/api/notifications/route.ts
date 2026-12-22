import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Notification } from '@/models/Notification';

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();

    const cutoff = new Date(Date.now() - THREE_DAYS_MS);
    await Notification.deleteMany({
      userId: user._id,
      readAt: { $lte: cutoff },
    });

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).lean(),
      Notification.countDocuments({ userId: user._id, readAt: { $exists: false } }),
    ]);

    return ok({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err);
  }
}
