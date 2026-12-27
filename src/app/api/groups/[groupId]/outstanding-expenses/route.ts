import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { computeExpensePairwiseDebts, type ExpensePairwiseDebt } from '@/services/balance.service';
import type { DailyConsolidationSuggestion } from '@/services/settlement.service';
import type { CurrencyCode } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    const url = new URL(request.url);
    const myId = user._id.toString();
    const debtorId = url.searchParams.get('debtorId') ?? myId;
    const creditorId = url.searchParams.get('creditorId') ?? undefined;

    const [, expenses, allocations] = await Promise.all([
      requireGroupMembership(groupId, user._id.toString()),
      Expense.find({ groupId, status: 'active' })
        .select('_id title expenseDate totalAmountMinor currency payerAllocations participantAllocations')
        .sort({ expenseDate: 1 })
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId,
        status: { $in: ['confirmed', 'pending'] },
      })
        .select('expenseId payerId recipientId amountMinor status')
        .lean(),
    ]);

    const outstandingDebts: ExpensePairwiseDebt[] = [];
    const owedToMeDebts: ExpensePairwiseDebt[] = [];
    const buckets = new Map<string, DailyConsolidationSuggestion>();

    for (const exp of expenses) {
      const debts = computeExpensePairwiseDebts(exp, allocations);
      for (const d of debts) {
        if (d.availableToPayMinor <= 0 && d.remainingMinor <= 0) continue;

        if (d.debtorId === debtorId && (!creditorId || d.creditorId === creditorId)) {
          outstandingDebts.push(d);
        }

        if (d.creditorId === myId) {
          owedToMeDebts.push(d);
        }

        if (d.debtorId === debtorId && d.availableToPayMinor > 0) {
          const dateKey = new Date(d.expenseDate).toISOString().slice(0, 10);
          const key = `${dateKey}|${d.creditorId}|${d.currency}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.expenseCount += 1;
            existing.totalAmountMinor += d.availableToPayMinor;
            existing.expenseIds.push(d.expenseId);
            existing.expenseTitles.push(d.title);
          } else {
            buckets.set(key, {
              dateKey,
              recipientId: d.creditorId,
              currency: d.currency as CurrencyCode,
              expenseCount: 1,
              totalAmountMinor: d.availableToPayMinor,
              expenseIds: [d.expenseId],
              expenseTitles: [d.title],
            });
          }
        }
      }
    }

    const dailySuggestions = Array.from(buckets.values()).filter((b) => b.expenseCount >= 2);

    return ok({
      outstandingDebts,
      owedToMeDebts,
      dailySuggestions,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
