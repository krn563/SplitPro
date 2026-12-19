import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Notification } from '@/models/Notification';

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ notificationId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { notificationId } = await context.params;
    const updated = await Notification.findOneAndUpdate(
      { _id: notificationId, userId: user._id },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!updated) return notFound('Notification not found');
    return ok({ notification: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
