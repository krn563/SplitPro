import { z } from 'zod';
import { badRequest, forbidden, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { Comment } from '@/models/Comment';
import { GroupMember } from '@/models/GroupMember';
import { calculateSplits, validatePayerAllocations } from '@/services/split.service';
import { computeExpensePairwiseDebts } from '@/services/balance.service';
import { logActivity, logAudit } from '@/services/notification.service';
import { currencyEnum, itemizedEntrySchema, payerAllocationSchema, splitTypeEnum } from '@/lib/validation/schemas';

const updateExpenseSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(2000).optional(),
  totalAmountMinor: z.number().int().positive().optional(),
  currency: currencyEnum.optional(),
  expenseDate: z.string().optional(),
  categoryName: z.string().trim().min(1).max(60).optional(),
  tags: z.array(z.string()).optional(),
  splitType: splitTypeEnum.optional(),
  payerAllocations: z.array(payerAllocationSchema).optional(),
  participantIds: z.array(z.string()).optional(),
  unequalAmountsMinor: z.record(z.string(), z.number().int().nonnegative()).optional(),
  percentages: z.record(z.string(), z.number().nonnegative()).optional(),
  shares: z.record(z.string(), z.number().positive()).optional(),
  items: z.array(itemizedEntrySchema).optional(),
  reason: z.string().trim().max(300).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;

    const expense = await Expense.findById(expenseId)
      .select('-history')
      .populate('groupId', 'name defaultCurrency')
      .populate('createdBy', 'name username')
      .populate('payerAllocations.userId', 'name username email')
      .populate('participantAllocations.userId', 'name username email')
      .lean();

    if (!expense || expense.status === 'deleted') {
      return notFound('Expense not found');
    }

    const expGroupId = (expense.groupId as unknown as { _id: { toString(): string } })._id.toString();

    const [, allocations, comments] = await Promise.all([
      requireGroupMembership(expGroupId, user._id.toString()),
      ExpenseSettlementAllocation.find({ expenseId })
        .sort({ createdAt: -1 })
        .populate('payerId', 'name username')
        .populate('recipientId', 'name username')
        .lean(),
      Comment.find({ entityType: 'expense', entityId: expenseId, groupId: expGroupId })
        .sort({ createdAt: 1 })
        .populate('userId', 'name username avatar')
        .lean(),
    ]);

    const activeAllocations = allocations.filter(
      (a) => a.status === 'confirmed' || a.status === 'pending'
    );
    const debts = computeExpensePairwiseDebts(expense, activeAllocations);

    return ok({ expense, debts, allocations, comments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const expense = await Expense.findById(expenseId);
    if (!expense || expense.status === 'deleted') {
      return notFound('Expense not found');
    }

    await requireGroupMembership(expense.groupId.toString(), user._id.toString());

    const input = updateExpenseSchema.parse(await request.json());

    const isFinancialEdit =
      input.totalAmountMinor !== undefined ||
      input.payerAllocations !== undefined ||
      input.participantIds !== undefined ||
      input.splitType !== undefined;

    const isDateOnlyEdit =
      input.expenseDate !== undefined &&
      input.title === undefined &&
      input.description === undefined &&
      input.notes === undefined &&
      input.categoryName === undefined &&
      input.tags === undefined &&
      !isFinancialEdit;

    const settlementCount = await ExpenseSettlementAllocation.countDocuments({
      expenseId: expense._id,
      status: { $in: ['confirmed', 'pending'] },
    });

    if (!isDateOnlyEdit && (settlementCount > 0 || expense.settlementStatus !== 'unpaid')) {
      return badRequest(
        'Editing is disabled after a partial or complete settlement has been recorded.',
        undefined,
        'EXPENSE_HAS_SETTLEMENTS'
      );
    }

    const prevAmount = expense.totalAmountMinor;
    const prevPayers = expense.payerAllocations.map((p) => ({
      userId: p.userId,
      amountMinor: p.amountMinor,
    }));
    const prevParticipants = expense.participantAllocations.map((p) => ({
      userId: p.userId,
      amountMinor: p.amountMinor,
    }));

    const nextAmount = input.totalAmountMinor ?? expense.totalAmountMinor;
    const nextSplitType = input.splitType ?? expense.splitType;
    const nextCurrency = input.currency ?? expense.currency;

    if (isFinancialEdit) {
      const nextPayers =
        input.payerAllocations ??
        expense.payerAllocations.map((p) => ({
          userId: p.userId.toString(),
          amountMinor: p.amountMinor,
        }));
      validatePayerAllocations(nextAmount, nextPayers);

      const nextParticipantIds =
        input.participantIds ??
        expense.participantAllocations.map((p) => p.userId.toString());

      const allUserIds = Array.from(
        new Set([...nextPayers.map((p) => p.userId), ...nextParticipantIds])
      );
      const activeMembers = await GroupMember.find({
        groupId: expense.groupId,
        userId: { $in: allUserIds },
        status: 'active',
      }).lean();
      if (activeMembers.length !== allUserIds.length) {
        return badRequest('All payers and participants must be active members of the group');
      }

      const splitResult = calculateSplits({
        totalAmountMinor: nextAmount,
        currency: nextCurrency,
        splitType: nextSplitType,
        participantIds: nextParticipantIds,
        unequalAmountsMinor: input.unequalAmountsMinor,
        percentages: input.percentages,
        shares: input.shares,
        items: input.items,
      });

      expense.totalAmountMinor = nextAmount;
      expense.currency = nextCurrency;
      expense.splitType = nextSplitType;
      expense.payerAllocations = nextPayers.map((p) => ({
        userId: p.userId as unknown as typeof expense.payerAllocations[0]['userId'],
        amountMinor: p.amountMinor,
      }));
      expense.participantAllocations = splitResult.allocations.map((a) => ({
        userId: a.userId as unknown as typeof expense.participantAllocations[0]['userId'],
        amountMinor: a.amountMinor,
        settledAmountMinor: 0,
        percentage: a.percentage,
        shares: a.shares,
      }));
    }

    if (input.title !== undefined) expense.title = input.title;
    if (input.description !== undefined) expense.description = input.description;
    if (input.notes !== undefined) expense.notes = input.notes;
    if (input.expenseDate !== undefined) expense.expenseDate = new Date(input.expenseDate);
    if (input.categoryName !== undefined) expense.categoryName = input.categoryName;
    if (input.tags !== undefined) expense.tags = input.tags;

    expense.history.push({
      editedBy: user._id,
      editedAt: new Date(),
      reason: input.reason ?? 'Updated expense',
      previousTitle: expense.title,
      updatedTitle: input.title ?? expense.title,
      previousAmountMinor: prevAmount,
      updatedAmountMinor: expense.totalAmountMinor,
      previousPayerAllocations: prevPayers,
      updatedPayerAllocations: expense.payerAllocations.map((p) => ({
        userId: p.userId,
        amountMinor: p.amountMinor,
      })),
      previousParticipantAllocations: prevParticipants,
      updatedParticipantAllocations: expense.participantAllocations.map((p) => ({
        userId: p.userId,
        amountMinor: p.amountMinor,
      })),
    });

    await expense.save();

    await logActivity({
      actorId: user._id,
      groupId: expense.groupId,
      entityType: 'expense',
      entityId: expense._id,
      action: 'expense_edited',
      summary: `Edited expense "${expense.title}"`,
    });

    await logAudit({
      actorId: user._id,
      action: 'expense_edited',
      entityType: 'Expense',
      entityId: expense._id,
      groupId: expense.groupId,
      changes: { previousAmountMinor: prevAmount, updatedAmountMinor: expense.totalAmountMinor },
    });

    return ok({ expense });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { expenseId } = await context.params;
    const expense = await Expense.findById(expenseId);
    if (!expense || expense.status === 'deleted') {
      return notFound('Expense not found');
    }

    await requireGroupMembership(expense.groupId.toString(), user._id.toString());

    if (expense.createdBy.toString() !== user._id.toString()) {
      return forbidden('Only the user who created this expense can delete it');
    }

    expense.status = 'deleted';
    expense.deletedAt = new Date();
    expense.deletedBy = user._id;
    await expense.save();

    await logActivity({
      actorId: user._id,
      groupId: expense.groupId,
      entityType: 'expense',
      entityId: expense._id,
      action: 'expense_deleted',
      summary: `Deleted expense "${expense.title}"`,
    });

    await logAudit({
      actorId: user._id,
      action: 'expense_deleted',
      entityType: 'Expense',
      entityId: expense._id,
      groupId: expense.groupId,
    });

    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
