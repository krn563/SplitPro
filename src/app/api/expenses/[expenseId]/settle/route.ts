import { z } from 'zod';
import { badRequest, created, handleApiError, notFound } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { paymentMethodEnum } from '@/lib/validation/schemas';
import { Expense } from '@/models/Expense';
import {
  getExpenseDebtsWithAllocations,
  recordSingleExpenseSettlement,
} from '@/services/settlement.service';

const settleSchema = z.object({
  recipientId: z.string().min(1),
  paymentMethod: paymentMethodEnum.default('upi'),
  paymentDate: z.string().optional(),
  paymentReference: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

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

    const input = settleSchema.parse(await request.json());
    const debts = await getExpenseDebtsWithAllocations(expenseId);
    const myDebt = debts.find(
      (d) => d.debtorId === user._id.toString() && d.creditorId === input.recipientId
    );

    if (!myDebt || myDebt.availableToPayMinor <= 0) {
      return badRequest('You have no remaining unpaid debt to this recipient on this expense');
    }

    const transaction = await recordSingleExpenseSettlement({
      expenseId,
      payerId: user._id.toString(),
      recipientId: input.recipientId,
      amountMinor: myDebt.availableToPayMinor,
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
