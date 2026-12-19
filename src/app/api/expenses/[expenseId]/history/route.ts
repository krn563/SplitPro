import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const expense = await Expense.findById(expenseId)
      .populate('history.editedBy', 'name username')
      .lean();
    if (!expense) return notFound('Expense not found');

    await requireGroupMembership(expense.groupId.toString(), user._id.toString());

    return ok({ history: expense.history });
  } catch (err) {
    return handleApiError(err);
  }
}
