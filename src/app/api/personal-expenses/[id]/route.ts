import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { personalExpenseSchema } from '@/lib/validation/schemas';
import { PersonalExpense } from '@/models/PersonalExpense';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireUser();
    const { id } = await context.params;
    const input = personalExpenseSchema.partial().parse(await request.json());

    const item = await PersonalExpense.findOneAndUpdate(
      { _id: id, userId: user._id },
      {
        $set: {
          ...input,
          ...(input.expenseDate ? { expenseDate: new Date(input.expenseDate) } : {}),
        },
      },
      { new: true }
    );
    if (!item) return notFound('Personal expense not found');
    return ok({ item });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireUser();
    const { id } = await context.params;
    const deleted = await PersonalExpense.findOneAndDelete({ _id: id, userId: user._id });
    if (!deleted) return notFound('Personal expense not found');
    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
