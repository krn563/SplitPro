import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { ensureDirectFriendship } from '@/services/friend-sync.service';
import { createNotification, logActivity } from '@/services/notification.service';

const respondSchema = z.object({
  action: z.enum(['accept', 'decline']),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const { action } = respondSchema.parse(await request.json());

    await connectDB();

    const expense = await Expense.findById(expenseId);
    if (!expense || expense.approvalStatus !== 'pending_acceptance') {
      return notFound('Pending direct expense not found');
    }

    if (expense.pendingRecipientId?.toString() !== user._id.toString()) {
      return badRequest('Only the invited participant can respond to this expense');
    }

    if (action === 'decline') {
      expense.approvalStatus = 'declined';
      expense.status = 'deleted';
      expense.deletedAt = new Date();
      expense.deletedBy = user._id;
      await expense.save();
      return ok({ status: 'declined' });
    }

    const friendship = await ensureDirectFriendship(
      expense.createdBy,
      user._id,
      expense.currency
    );

    expense.approvalStatus = 'approved';
    expense.pendingRecipientId = undefined;
    if (friendship.directGroupId) {
      expense.groupId = friendship.directGroupId;
    }
    await expense.save();

    await logActivity({
      actorId: user._id,
      groupId: expense.groupId,
      entityType: 'expense',
      entityId: expense._id,
      action: 'direct_expense_accepted',
      summary: `Accepted direct expense "${expense.title}"`,
    });

    await createNotification({
      userId: expense.createdBy,
      type: 'direct_expense_accepted',
      title: 'Direct expense accepted',
      message: `${user.name} accepted "${expense.title}" and is now in your Friends list.`,
      entityType: 'friendship',
      entityId: friendship._id,
      groupId: expense.groupId,
    });

    return ok({
      status: 'accepted',
      friendshipId: friendship._id.toString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
