import { created, handleApiError, notFound } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { partialPaymentSchema } from '@/lib/validation/schemas';
import { Expense } from '@/models/Expense';
import { recordSingleExpenseSettlement } from '@/services/settlement.service';

export async function POST(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const expense = await Expense.findById(expenseId).lean();
    if (!expense || expense.status === 'deleted') {
      return notFound('Expense not found');
    }

    await requireGroupMembership(expense.groupId.toString(), user._id.toString());

    const input = partialPaymentSchema.parse(await request.json());
    const payerId = input.payerId ?? user._id.toString();

    const transaction = await recordSingleExpenseSettlement({
      expenseId,
      payerId,
      recipientId: input.recipientId,
      amountMinor: input.amountMinor,
      paymentMethod: input.paymentMethod,
      paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
      paymentReference: input.paymentReference,
      notes: input.notes,
      idempotencyKey: input.idempotencyKey,
      createdBy: user._id.toString(),
    });

    return created({ transaction });
  } catch (err) {
    return handleApiError(err);
  }
}
