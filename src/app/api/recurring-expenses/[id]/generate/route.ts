import { connectDB } from '@/lib/db/connection';
import { badRequest, created, handleApiError, notFound } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { PersonalExpense } from '@/models/PersonalExpense';
import { RecurringExpense } from '@/models/RecurringExpense';
import { createGroupExpense } from '@/services/expense.service';

function advanceOccurrence(
  current: Date,
  frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom',
  interval: number
): Date {
  const next = new Date(current);
  switch (frequency) {
    case 'daily':
      next.setDate(next.getDate() + interval);
      break;
    case 'weekly':
      next.setDate(next.getDate() + 7 * interval);
      break;
    case 'monthly':
      next.setMonth(next.getMonth() + interval);
      break;
    case 'quarterly':
      next.setMonth(next.getMonth() + 3 * interval);
      break;
    case 'yearly':
      next.setFullYear(next.getFullYear() + interval);
      break;
    case 'custom':
    default:
      next.setDate(next.getDate() + Math.max(interval, 1));
      break;
  }
  return next;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireUser();
    const { id } = await context.params;
    await connectDB();

    const item = await RecurringExpense.findById(id);
    if (!item) return notFound('Recurring expense not found');

    if (item.status === 'cancelled' || item.status === 'completed') {
      return badRequest(`Cannot record a ${item.status} recurring schedule`);
    }

    const myId = user._id.toString();
    const isCreator = item.createdBy.toString() === myId;
    if (item.scope === 'group' && item.groupId) {
      await requireGroupMembership(item.groupId.toString(), myId);
    } else if (!isCreator) {
      return notFound('Recurring expense not found');
    }

    const now = new Date();
    let createdExpense: unknown = null;

    if (item.scope === 'group' && item.groupId) {
      const participantIds = item.template.participantAllocations.map((p) => p.userId.toString());
      const payerAllocations = item.template.payerAllocations.map((p) => ({
        userId: p.userId.toString(),
        amountMinor: p.amountMinor,
      }));

      const unequalAmountsMinor =
        item.template.splitType === 'unequal' || item.template.splitType === 'exact'
          ? Object.fromEntries(
              item.template.participantAllocations.map((p) => [
                p.userId.toString(),
                p.amountMinor,
              ])
            )
          : undefined;

      createdExpense = await createGroupExpense({
        groupId: item.groupId.toString(),
        actorId: myId,
        title: item.template.title,
        description: item.template.description,
        totalAmountMinor: item.template.amountMinor,
        currency: item.template.currency,
        expenseDate: now,
        categoryName: item.template.categoryName,
        splitType: unequalAmountsMinor ? 'unequal' : item.template.splitType,
        payerAllocations,
        participantIds,
        unequalAmountsMinor,
        recurrenceId: item._id.toString(),
      });
    } else {
      createdExpense = await PersonalExpense.create({
        userId: item.createdBy,
        type: 'expense',
        title: item.template.title,
        description: item.template.description,
        amountMinor: item.template.amountMinor,
        currency: item.template.currency,
        categoryName: item.template.categoryName,
        expenseDate: now,
        recurrenceId: item._id,
      });
    }

    const baseDate = item.nextOccurrence > now ? item.nextOccurrence : now;
    const nextDue = advanceOccurrence(
      baseDate,
      item.recurrenceRule.frequency,
      item.recurrenceRule.interval ?? 1
    );

    item.lastOccurrence = now;
    item.nextOccurrence = nextDue;
    if (item.recurrenceRule.endDate && nextDue > item.recurrenceRule.endDate) {
      item.status = 'completed';
    }
    await item.save();

    return created({ expense: createdExpense, item });
  } catch (err) {
    return handleApiError(err);
  }
}
