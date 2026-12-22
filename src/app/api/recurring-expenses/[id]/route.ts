import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { handleApiError, notFound, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { RecurringExpense } from '@/models/RecurringExpense';

const patchSchema = z.object({
  status: z.enum(['active', 'paused', 'cancelled']).optional(),
  amountMinor: z.number().int().positive().optional(),
  title: z.string().trim().min(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireUser();
    const { id } = await context.params;
    const input = patchSchema.parse(await request.json());
    await connectDB();

    const item = await RecurringExpense.findOne({ _id: id, createdBy: user._id });
    if (!item) return notFound('Recurring expense not found');

    if (input.status) item.status = input.status;
    if (input.amountMinor) item.template.amountMinor = input.amountMinor;
    if (input.title) item.template.title = input.title;
    await item.save();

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
    await connectDB();

    const deleted = await RecurringExpense.findOneAndDelete({ _id: id, createdBy: user._id });
    if (!deleted) return notFound('Recurring expense not found');

    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
