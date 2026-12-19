import { created, handleApiError, notFound } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { createGroupExpense } from '@/services/expense.service';

export async function POST(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const source = await Expense.findById(expenseId).lean();
    if (!source || source.status === 'deleted') {
      return notFound('Expense not found');
    }

    await requireGroupMembership(source.groupId.toString(), user._id.toString());

    const unequalAmountsMinor: Record<string, number> = {};
    for (const p of source.participantAllocations) {
      unequalAmountsMinor[p.userId.toString()] = p.amountMinor;
    }

    const duplicate = await createGroupExpense({
      groupId: source.groupId.toString(),
      actorId: user._id.toString(),
      title: `${source.title} (Copy)`,
      description: source.description,
      notes: source.notes,
      totalAmountMinor: source.totalAmountMinor,
      currency: source.currency,
      expenseDate: new Date(),
      categoryName: source.categoryName,
      tags: source.tags,
      splitType: 'unequal',
      payerAllocations: source.payerAllocations.map((p) => ({
        userId: p.userId.toString(),
        amountMinor: p.amountMinor,
      })),
      participantIds: source.participantAllocations.map((p) => p.userId.toString()),
      unequalAmountsMinor,
    });

    return created({ expense: duplicate });
  } catch (err) {
    return handleApiError(err);
  }
}
