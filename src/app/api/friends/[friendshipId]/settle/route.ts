import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, created, handleApiError, notFound } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { paymentMethodEnum } from '@/lib/validation/schemas';
import { Friendship } from '@/models/Friendship';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { computeExpensePairwiseDebts } from '@/services/balance.service';
import {
  recordCombinedSettlement,
  recordSingleExpenseSettlement,
} from '@/services/settlement.service';

const friendSettleSchema = z.object({
  mode: z.enum(['individual', 'combined']),
  expenseIds: z.array(z.string().min(1)).min(1),
  amountMinor: z.number().int().positive().optional(),
  paymentMethod: paymentMethodEnum.default('upi'),
  paymentReference: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ friendshipId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { friendshipId } = await context.params;
    const input = friendSettleSchema.parse(await request.json());

    await connectDB();
    const myId = user._id.toString();

    const friendship = await Friendship.findById(friendshipId).lean();
    if (!friendship || friendship.status !== 'accepted') {
      return notFound('Friendship not found');
    }

    const reqId = friendship.requesterId.toString();
    const recId = friendship.recipientId.toString();
    if (reqId !== myId && recId !== myId) {
      return notFound('Friendship not found');
    }
    const friendId = reqId === myId ? recId : reqId;

    const expenses = await Expense.find({
      _id: { $in: input.expenseIds },
      status: 'active',
    }).lean();

    if (expenses.length === 0) {
      return badRequest('No valid expenses selected');
    }

    const allocations = await ExpenseSettlementAllocation.find({
      expenseId: { $in: expenses.map((e) => e._id) },
      status: { $in: ['confirmed', 'pending'] },
    }).lean();

    if (input.mode === 'individual') {
      const exp = expenses[0];
      const debts = computeExpensePairwiseDebts(exp, allocations);
      const debt = debts.find((d) => d.debtorId === myId && d.creditorId === friendId);
      if (!debt || debt.availableToPayMinor <= 0) {
        return badRequest('You have no remaining unpaid debt to this friend on this expense');
      }

      const payAmount = input.amountMinor ?? debt.availableToPayMinor;
      const tx = await recordSingleExpenseSettlement({
        expenseId: exp._id.toString(),
        payerId: myId,
        recipientId: friendId,
        amountMinor: payAmount,
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference,
        notes: input.notes,
        createdBy: myId,
      });

      return created({ transactions: [tx] });
    }

    // Combined mode: group selected expenses by (groupId, currency) so each group
    // gets a properly scoped SettlementTransaction that reconciles group & friend balances.
    const buckets = new Map<
      string,
      { groupId: string; expenseIds: string[]; totalMinor: number }
    >();

    for (const exp of expenses) {
      const debts = computeExpensePairwiseDebts(exp, allocations);
      const debt = debts.find((d) => d.debtorId === myId && d.creditorId === friendId);
      if (!debt || debt.availableToPayMinor <= 0) continue;

      const gid = exp.groupId.toString();
      const key = `${gid}|${exp.currency}`;
      const existing = buckets.get(key) ?? { groupId: gid, expenseIds: [], totalMinor: 0 };
      existing.expenseIds.push(exp._id.toString());
      existing.totalMinor += debt.availableToPayMinor;
      buckets.set(key, existing);
    }

    if (buckets.size === 0) {
      return badRequest('None of the selected expenses have unpaid debt owed to this friend');
    }

    const transactions = [];
    for (const bucket of buckets.values()) {
      const tx = await recordCombinedSettlement({
        groupId: bucket.groupId,
        payerId: myId,
        recipientId: friendId,
        totalAmountMinor: bucket.totalMinor,
        expenseIds: bucket.expenseIds,
        allocationMode: 'chronological',
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference,
        notes: input.notes,
        createdBy: myId,
      });
      transactions.push(tx);
    }

    return created({ transactions });
  } catch (err) {
    return handleApiError(err);
  }
}
