import mongoose from 'mongoose';
import { connectDB } from '@/lib/db/connection';
import { AppError } from '@/lib/api/response';
import { convertMinorAmount } from '@/lib/currency';
import { Group } from '@/models/Group';
import { Expense, type IExpense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { GroupMember } from '@/models/GroupMember';
import { calculateSplits, validatePayerAllocations } from '@/services/split.service';
import { createNotification, logActivity, logAudit } from '@/services/notification.service';
import type { CurrencyCode, ItemizedEntry, PayerAllocation, SplitType } from '@/types';

export interface CreateExpenseInput {
  groupId: string;
  actorId: string;
  title: string;
  description?: string;
  notes?: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  expenseDate?: Date;
  categoryName: string;
  tags?: string[];
  splitType: SplitType;
  payerAllocations: PayerAllocation[];
  participantIds: string[];
  unequalAmountsMinor?: Record<string, number>;
  percentages?: Record<string, number>;
  shares?: Record<string, number>;
  items?: ItemizedEntry[];
  taxMinor?: number;
  tipMinor?: number;
  discountMinor?: number;
  receiptReferences?: string[];
  recurrenceId?: string;
}

export async function createGroupExpense(input: CreateExpenseInput): Promise<IExpense> {
  await connectDB();

  const group = await Group.findById(input.groupId);
  if (!group || group.archived) {
    throw new AppError('Group not found or archived', 404, 'GROUP_NOT_FOUND');
  }

  // Validate all payers and participants are active group members
  const allUserIds = Array.from(
    new Set([
      ...input.payerAllocations.map((p) => p.userId),
      ...input.participantIds,
    ])
  );

  const activeMembers = await GroupMember.find({
    groupId: input.groupId,
    userId: { $in: allUserIds },
    status: 'active',
  }).lean();

  if (activeMembers.length !== allUserIds.length) {
    throw new AppError(
      'All payers and participants must be active members of the group',
      400,
      'INVALID_GROUP_PARTICIPANTS'
    );
  }

  validatePayerAllocations(input.totalAmountMinor, input.payerAllocations);

  const splitResult = calculateSplits({
    totalAmountMinor: input.totalAmountMinor,
    currency: input.currency,
    splitType: input.splitType,
    participantIds: input.participantIds,
    unequalAmountsMinor: input.unequalAmountsMinor,
    percentages: input.percentages,
    shares: input.shares,
    items: input.items,
    taxMinor: input.taxMinor,
    tipMinor: input.tipMinor,
    discountMinor: input.discountMinor,
  });

  const { convertedMinor, rateUsed } = convertMinorAmount(
    input.totalAmountMinor,
    input.currency,
    group.defaultCurrency
  );

  const expense = await Expense.create({
    title: input.title,
    description: input.description,
    notes: input.notes,
    groupId: new mongoose.Types.ObjectId(input.groupId),
    createdBy: new mongoose.Types.ObjectId(input.actorId),
    expenseDate: input.expenseDate ?? new Date(),
    totalAmountMinor: input.totalAmountMinor,
    currency: input.currency,
    groupCurrencyAmountMinor: convertedMinor,
    exchangeRateUsed: rateUsed,
    categoryName: input.categoryName,
    tags: input.tags ?? [],
    splitType: input.splitType,
    payerAllocations: input.payerAllocations.map((p) => ({
      userId: new mongoose.Types.ObjectId(p.userId),
      amountMinor: p.amountMinor,
    })),
    participantAllocations: splitResult.allocations.map((a) => ({
      userId: new mongoose.Types.ObjectId(a.userId),
      amountMinor: a.amountMinor,
      settledAmountMinor: 0,
      percentage: a.percentage,
      shares: a.shares,
    })),
    items: (input.items ?? []).map((item) => ({
      ...item,
      taxMinor: item.taxMinor ?? 0,
      discountMinor: item.discountMinor ?? 0,
      assignedUserIds: item.assignedUserIds.map((id) => new mongoose.Types.ObjectId(id)),
    })),
    taxMinor: input.taxMinor ?? 0,
    tipMinor: input.tipMinor ?? 0,
    discountMinor: input.discountMinor ?? 0,
    receiptReferences: (input.receiptReferences ?? []).map(
      (id) => new mongoose.Types.ObjectId(id)
    ),
    recurrenceId: input.recurrenceId
      ? new mongoose.Types.ObjectId(input.recurrenceId)
      : undefined,
    settledAmountMinor: 0,
    settlementStatus: 'unpaid',
    status: 'active',
  });

  await logActivity({
    actorId: input.actorId,
    groupId: input.groupId,
    entityType: 'expense',
    entityId: expense._id,
    action: 'expense_created',
    summary: `Added expense "${expense.title}"`,
    metadata: {
      totalAmountMinor: expense.totalAmountMinor,
      currency: expense.currency,
    },
  });

  await logAudit({
    actorId: input.actorId,
    action: 'expense_created',
    entityType: 'Expense',
    entityId: expense._id,
    groupId: input.groupId,
    changes: {
      totalAmountMinor: expense.totalAmountMinor,
      currency: expense.currency,
      splitType: expense.splitType,
    },
  });

  // Notify other participants
  const notifyIds = allUserIds.filter((uid) => uid !== input.actorId);
  await Promise.all(
    notifyIds.map((uid) =>
      createNotification({
        userId: uid,
        type: 'expense_created',
        title: 'New expense added',
        message: `"${expense.title}" was added to ${group.name}.`,
        entityType: 'expense',
        entityId: expense._id,
        groupId: group._id,
      })
    )
  );

  return expense;
}

export async function recalculateExpenseSettlementState(expenseId: string): Promise<void> {
  const expense = await Expense.findById(expenseId);
  if (!expense) return;

  const allocations = await ExpenseSettlementAllocation.find({
    expenseId: expense._id,
    status: { $in: ['confirmed', 'pending', 'disputed'] },
  }).lean();

  // Compute total net debt on the expense (sum of creditor net amounts)
  const netByUser = new Map<string, number>();
  for (const p of expense.payerAllocations) {
    const uid = p.userId.toString();
    netByUser.set(uid, (netByUser.get(uid) ?? 0) + p.amountMinor);
  }
  for (const part of expense.participantAllocations) {
    const uid = part.userId.toString();
    netByUser.set(uid, (netByUser.get(uid) ?? 0) - part.amountMinor);
  }

  let totalDebtMinor = 0;
  for (const net of netByUser.values()) {
    if (net > 0) totalDebtMinor += net;
  }

  let confirmedMinor = 0;
  let pendingMinor = 0;
  let hasDisputed = false;

  const confirmedByPayer = new Map<string, number>();
  for (const alloc of allocations) {
    if (alloc.status === 'confirmed') {
      confirmedMinor += alloc.amountMinor;
      const pid = alloc.payerId.toString();
      confirmedByPayer.set(pid, (confirmedByPayer.get(pid) ?? 0) + alloc.amountMinor);
    } else if (alloc.status === 'pending') {
      pendingMinor += alloc.amountMinor;
    } else if (alloc.status === 'disputed') {
      hasDisputed = true;
    }
  }

  for (const part of expense.participantAllocations) {
    const uid = part.userId.toString();
    part.settledAmountMinor = confirmedByPayer.get(uid) ?? 0;
  }

  expense.settledAmountMinor = confirmedMinor;

  if (hasDisputed) {
    expense.settlementStatus = 'disputed';
  } else if (totalDebtMinor === 0 || confirmedMinor >= totalDebtMinor) {
    expense.settlementStatus = 'fully_paid';
  } else if (pendingMinor > 0 && confirmedMinor + pendingMinor >= totalDebtMinor) {
    expense.settlementStatus = 'pending_confirmation';
  } else if (confirmedMinor > 0 || pendingMinor > 0) {
    expense.settlementStatus = 'partially_paid';
  } else {
    expense.settlementStatus = 'unpaid';
  }

  await expense.save();
}
