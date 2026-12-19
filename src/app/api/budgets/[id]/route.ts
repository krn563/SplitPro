import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Budget } from '@/models/Budget';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireUser();
    const { id } = await context.params;
    const deleted = await Budget.findOneAndDelete({ _id: id, userId: user._id });
    if (!deleted) return notFound('Budget not found');
    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
