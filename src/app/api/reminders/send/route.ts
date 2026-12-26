import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, ok, tooManyRequests } from '@/lib/api/response';
import { checkRateLimit } from '@/lib/api/rate-limit';
import { requireUser } from '@/lib/auth/middleware';
import { formatMoney } from '@/lib/currency';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { GroupMember } from '@/models/GroupMember';
import { computeExpensePairwiseDebts } from '@/services/balance.service';
import { createNotificationWithStatus } from '@/services/notification.service';
import type { CurrencyCode } from '@/types';

const sendReminderSchema = z.object({
  expenseIds: z.array(z.string()).min(1).max(100),
  friendId: z.string().optional(),
  friendshipId: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const rl = checkRateLimit(`remind:${user._id.toString()}`, 20, 60_000);
    if (!rl.allowed) {
      return tooManyRequests('Too many reminders sent. Please wait a minute.');
    }
    const input = sendReminderSchema.parse(await request.json());
    await connectDB();

    const myId = user._id.toString();

    const expenses = await Expense.find({
      _id: { $in: input.expenseIds },
      status: 'active',
    }).lean();

    if (expenses.length === 0) {
      return badRequest('No active expenses found for the selected items');
    }

    const groupIds = Array.from(new Set(expenses.map((e) => e.groupId.toString())));
    const memberships = await GroupMember.find({
      groupId: { $in: groupIds },
      userId: user._id,
      status: 'active',
    }).lean();

    const memberGroupSet = new Set(memberships.map((m) => m.groupId.toString()));
    for (const gid of groupIds) {
      if (!memberGroupSet.has(gid)) {
        return badRequest('You are not an active member of one or more selected groups');
      }
    }

    const allocations = await ExpenseSettlementAllocation.find({
      expenseId: { $in: expenses.map((e) => e._id) },
      status: { $in: ['confirmed', 'pending'] },
    }).lean();

    const byDebtor = new Map<
      string,
      {
        amountsByCurrency: Map<CurrencyCode, number>;
        titles: string[];
        primaryExpenseId: string;
        primaryGroupId: string;
      }
    >();

    for (const exp of expenses) {
      const debts = computeExpensePairwiseDebts(exp, allocations);

      let relevantDebts = debts.filter((d) => d.remainingMinor > 0 && d.debtorId !== myId);

      if (input.friendId) {
        relevantDebts = relevantDebts.filter(
          (d) => d.debtorId === input.friendId && d.creditorId === myId
        );
      } else {
        const owedToMe = relevantDebts.filter((d) => d.creditorId === myId);
        if (owedToMe.length > 0) {
          relevantDebts = owedToMe;
        }
      }

      for (const d of relevantDebts) {
        const entry = byDebtor.get(d.debtorId) ?? {
          amountsByCurrency: new Map<CurrencyCode, number>(),
          titles: [],
          primaryExpenseId: exp._id.toString(),
          primaryGroupId: exp.groupId.toString(),
        };
        const cur = exp.currency as CurrencyCode;
        entry.amountsByCurrency.set(cur, (entry.amountsByCurrency.get(cur) ?? 0) + d.remainingMinor);
        if (!entry.titles.includes(exp.title)) {
          entry.titles.push(exp.title);
        }
        byDebtor.set(d.debtorId, entry);
      }
    }

    if (byDebtor.size === 0) {
      return badRequest(
        input.friendId
          ? 'This friend has no outstanding dues on the selected expense(s)'
          : 'No members have outstanding dues on the selected expense(s)'
      );
    }

    const recipients: string[] = [];
    let pushSentCount = 0;
    const pushErrors: string[] = [];

    for (const [debtorId, info] of byDebtor.entries()) {
      const amountParts = Array.from(info.amountsByCurrency.entries()).map(([cur, amt]) =>
        formatMoney(amt, cur)
      );
      const amountText = amountParts.join(' + ');

      const previewTitles = info.titles.slice(0, 2).join(', ');
      const extraCount = info.titles.length > 2 ? ` (+${info.titles.length - 2} more)` : '';
      const expenseSummary = `${previewTitles}${extraCount}`;

      const entityType =
        input.friendshipId && info.titles.length > 1
          ? 'friendship'
          : info.titles.length === 1
            ? 'expense'
            : 'group';
      const entityId =
        entityType === 'friendship'
          ? input.friendshipId!
          : entityType === 'expense'
            ? info.primaryExpenseId
            : info.primaryGroupId;

      const { push } = await createNotificationWithStatus({
        userId: debtorId,
        type: 'payment_reminder',
        title: 'Payment Reminder',
        message: `${user.name} reminded you to settle ${amountText} for ${expenseSummary}.`,
        entityType,
        entityId,
        groupId: info.primaryGroupId,
      });

      pushSentCount += push.sent;
      if (push.sent === 0 && push.error) {
        pushErrors.push(push.error);
      }
      recipients.push(debtorId);
    }

    return ok({
      sentCount: recipients.length,
      pushSentCount,
      pushErrors,
      recipients,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
