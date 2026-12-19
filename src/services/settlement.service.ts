import mongoose from 'mongoose';
import { connectDB } from '@/lib/db/connection';
import { AppError } from '@/lib/api/response';
import { Expense } from '@/models/Expense';
import { SettlementTransaction, type ISettlementTransaction } from '@/models/SettlementTransaction';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { computeExpensePairwiseDebts, type ExpensePairwiseDebt } from '@/services/balance.service';
import { allocateSettlementAmount } from '@/services/settlement-allocation.service';
import { recalculateExpenseSettlementState } from '@/services/expense.service';
import { createNotification, logActivity, logAudit } from '@/services/notification.service';
import type { CurrencyCode, PaymentMethod } from '@/types';

export async function getExpenseDebtsWithAllocations(expenseId: string): Promise<ExpensePairwiseDebt[]> {
  await connectDB();
  const expense = await Expense.findById(expenseId).lean();
  if (!expense || expense.status === 'deleted') {
    throw new AppError('Expense not found', 404, 'EXPENSE_NOT_FOUND');
  }

  const allocations = await ExpenseSettlementAllocation.find({
    expenseId: expense._id,
    status: { $in: ['confirmed', 'pending'] },
  }).lean();

  return computeExpensePairwiseDebts(expense, allocations);
}

export async function getGroupOutstandingDebts(
  groupId: string,
  debtorId?: string,
  creditorId?: string
): Promise<ExpensePairwiseDebt[]> {
  await connectDB();
  const expenses = await Expense.find({ groupId, status: 'active' }).sort({ expenseDate: 1 }).lean();
  const allocations = await ExpenseSettlementAllocation.find({
    groupId,
    status: { $in: ['confirmed', 'pending'] },
  }).lean();

  const allDebts: ExpensePairwiseDebt[] = [];
  for (const exp of expenses) {
    const debts = computeExpensePairwiseDebts(exp, allocations);
    for (const d of debts) {
      if (d.availableToPayMinor <= 0 && d.remainingMinor <= 0) continue;
      if (debtorId && d.debtorId !== debtorId) continue;
      if (creditorId && d.creditorId !== creditorId) continue;
      allDebts.push(d);
    }
  }

  return allDebts;
}

export interface DailyConsolidationSuggestion {
  dateKey: string;
  recipientId: string;
  currency: CurrencyCode;
  expenseCount: number;
  totalAmountMinor: number;
  expenseIds: string[];
  expenseTitles: string[];
}

export async function getDailyConsolidationSuggestions(
  groupId: string,
  debtorId: string
): Promise<DailyConsolidationSuggestion[]> {
  const debts = await getGroupOutstandingDebts(groupId, debtorId);
  const buckets = new Map<string, DailyConsolidationSuggestion>();

  for (const d of debts) {
    if (d.availableToPayMinor <= 0) continue;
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
        currency: d.currency,
        expenseCount: 1,
        totalAmountMinor: d.availableToPayMinor,
        expenseIds: [d.expenseId],
        expenseTitles: [d.title],
      });
    }
  }

  return Array.from(buckets.values()).filter((b) => b.expenseCount >= 2);
}

export async function recordSingleExpenseSettlement(input: {
  expenseId: string;
  payerId: string;
  recipientId: string;
  amountMinor: number;
  paymentMethod: PaymentMethod;
  paymentDate?: Date;
  paymentReference?: string;
  notes?: string;
  idempotencyKey?: string;
  createdBy: string;
}): Promise<ISettlementTransaction> {
  await connectDB();

  if (input.idempotencyKey) {
    const existing = await SettlementTransaction.findOne({
      idempotencyKey: input.idempotencyKey,
    });
    if (existing) return existing;
  }

  const expense = await Expense.findById(input.expenseId).lean();
  if (!expense || expense.status === 'deleted') {
    throw new AppError('Expense not found', 404, 'EXPENSE_NOT_FOUND');
  }

  const debts = await getExpenseDebtsWithAllocations(input.expenseId);
  const debt = debts.find(
    (d) => d.debtorId === input.payerId && d.creditorId === input.recipientId
  );

  if (!debt || debt.availableToPayMinor <= 0) {
    throw new AppError(
      'No outstanding debt found between this payer and recipient for this expense',
      400,
      'NO_OUTSTANDING_DEBT'
    );
  }

  if (input.amountMinor > debt.availableToPayMinor) {
    throw new AppError(
      `Payment (${input.amountMinor}) exceeds available outstanding debt (${debt.availableToPayMinor})`,
      400,
      'OVERPAYMENT_NOT_ALLOWED'
    );
  }

  const remaining = debt.availableToPayMinor - input.amountMinor;
  const isPartial = remaining > 0;

  const tx = await SettlementTransaction.create({
    groupId: expense.groupId,
    payerId: new mongoose.Types.ObjectId(input.payerId),
    recipientId: new mongoose.Types.ObjectId(input.recipientId),
    totalAmountMinor: input.amountMinor,
    currency: expense.currency,
    paymentDate: input.paymentDate ?? new Date(),
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference,
    notes: input.notes,
    transactionType: isPartial ? 'partial' : 'single',
    status: 'pending',
    allocations: [
      {
        expenseId: expense._id,
        amountMinor: input.amountMinor,
        allocationStatus: isPartial ? 'partial' : 'full',
        previousOutstandingAmountMinor: debt.availableToPayMinor,
        remainingOutstandingAmountMinor: remaining,
      },
    ],
    idempotencyKey: input.idempotencyKey,
    createdBy: new mongoose.Types.ObjectId(input.createdBy),
  });

  await ExpenseSettlementAllocation.create({
    expenseId: expense._id,
    settlementTransactionId: tx._id,
    groupId: expense.groupId,
    payerId: new mongoose.Types.ObjectId(input.payerId),
    recipientId: new mongoose.Types.ObjectId(input.recipientId),
    amountMinor: input.amountMinor,
    status: 'pending',
  });

  await recalculateExpenseSettlementState(input.expenseId);

  await logActivity({
    actorId: input.createdBy,
    groupId: expense.groupId,
    entityType: 'settlement',
    entityId: tx._id,
    action: isPartial ? 'partial_payment_recorded' : 'settlement_recorded',
    summary: `Recorded ${isPartial ? 'partial ' : ''}payment for "${expense.title}"`,
    metadata: { amountMinor: input.amountMinor, currency: expense.currency },
  });

  await createNotification({
    userId: input.recipientId,
    type: 'partial_payment',
    title: isPartial ? 'Partial payment recorded' : 'Payment recorded',
    message: `A payment for "${expense.title}" is awaiting your confirmation.`,
    entityType: 'settlement',
    entityId: tx._id,
    groupId: expense.groupId,
  });

  return tx;
}

export async function recordCombinedSettlement(input: {
  groupId: string;
  payerId: string;
  recipientId: string;
  totalAmountMinor: number;
  expenseIds: string[];
  allocationMode: 'chronological' | 'manual';
  manualAllocations?: Record<string, number>;
  paymentMethod: PaymentMethod;
  paymentDate?: Date;
  paymentReference?: string;
  notes?: string;
  idempotencyKey?: string;
  createdBy: string;
}): Promise<ISettlementTransaction> {
  await connectDB();

  if (input.idempotencyKey) {
    const existing = await SettlementTransaction.findOne({
      idempotencyKey: input.idempotencyKey,
    });
    if (existing) return existing;
  }

  const debts = await getGroupOutstandingDebts(
    input.groupId,
    input.payerId,
    input.recipientId
  );

  const selectedSet = new Set(input.expenseIds);
  const selectedDebts = debts.filter(
    (d) => selectedSet.has(d.expenseId) && d.availableToPayMinor > 0
  );

  if (selectedDebts.length === 0) {
    throw new AppError(
      'None of the selected expenses have outstanding debt to this recipient',
      400,
      'NO_OUTSTANDING_EXPENSES'
    );
  }

  // Ensure all selected expenses share the same currency
  const currencies = new Set(selectedDebts.map((d) => d.currency));
  if (currencies.size > 1) {
    throw new AppError(
      'Combined settlement expenses must share the same currency',
      400,
      'MIXED_CURRENCIES_NOT_ALLOWED'
    );
  }
  const currency = selectedDebts[0].currency;

  const allocations = allocateSettlementAmount(
    input.totalAmountMinor,
    selectedDebts.map((d) => ({
      expenseId: d.expenseId,
      outstandingMinor: d.availableToPayMinor,
      createdAt: new Date(d.expenseDate),
    })),
    input.allocationMode,
    input.manualAllocations
  );

  const tx = await SettlementTransaction.create({
    groupId: new mongoose.Types.ObjectId(input.groupId),
    payerId: new mongoose.Types.ObjectId(input.payerId),
    recipientId: new mongoose.Types.ObjectId(input.recipientId),
    totalAmountMinor: input.totalAmountMinor,
    currency,
    paymentDate: input.paymentDate ?? new Date(),
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference,
    notes: input.notes,
    transactionType: 'combined',
    status: 'pending',
    allocations: allocations.map((a) => ({
      expenseId: new mongoose.Types.ObjectId(a.expenseId),
      amountMinor: a.amountMinor,
      allocationStatus: a.allocationStatus,
      previousOutstandingAmountMinor: a.previousOutstandingAmountMinor,
      remainingOutstandingAmountMinor: a.remainingOutstandingAmountMinor,
    })),
    idempotencyKey: input.idempotencyKey,
    createdBy: new mongoose.Types.ObjectId(input.createdBy),
  });

  await ExpenseSettlementAllocation.insertMany(
    allocations.map((a) => ({
      expenseId: new mongoose.Types.ObjectId(a.expenseId),
      settlementTransactionId: tx._id,
      groupId: new mongoose.Types.ObjectId(input.groupId),
      payerId: new mongoose.Types.ObjectId(input.payerId),
      recipientId: new mongoose.Types.ObjectId(input.recipientId),
      amountMinor: a.amountMinor,
      status: 'pending',
    }))
  );

  await Promise.all(
    allocations.map((a) => recalculateExpenseSettlementState(a.expenseId))
  );

  await logActivity({
    actorId: input.createdBy,
    groupId: input.groupId,
    entityType: 'settlement',
    entityId: tx._id,
    action: 'combined_settlement_recorded',
    summary: `Recorded combined settlement covering ${allocations.length} expense(s)`,
    metadata: {
      totalAmountMinor: input.totalAmountMinor,
      currency,
      expenseCount: allocations.length,
    },
  });

  await createNotification({
    userId: input.recipientId,
    type: 'combined_settlement',
    title: 'Combined settlement recorded',
    message: `A combined payment covering ${allocations.length} expenses is awaiting confirmation.`,
    entityType: 'settlement',
    entityId: tx._id,
    groupId: tx.groupId,
  });

  return tx;
}

export async function confirmSettlementTransaction(
  settlementId: string,
  actorId: string
): Promise<ISettlementTransaction> {
  await connectDB();

  const tx = await SettlementTransaction.findById(settlementId);
  if (!tx) {
    throw new AppError('Settlement transaction not found', 404, 'SETTLEMENT_NOT_FOUND');
  }

  if (tx.recipientId.toString() !== actorId) {
    throw new AppError(
      'Only the payment recipient can confirm this settlement',
      403,
      'ONLY_RECIPIENT_CAN_CONFIRM'
    );
  }

  if (tx.status === 'confirmed') {
    throw new AppError('Settlement is already confirmed', 409, 'ALREADY_CONFIRMED');
  }
  if (tx.status === 'cancelled') {
    throw new AppError('Cancelled settlements cannot be confirmed', 400, 'SETTLEMENT_CANCELLED');
  }

  tx.status = 'confirmed';
  tx.confirmedBy = new mongoose.Types.ObjectId(actorId);
  tx.confirmedAt = new Date();
  await tx.save();

  await ExpenseSettlementAllocation.updateMany(
    { settlementTransactionId: tx._id },
    { $set: { status: 'confirmed' } }
  );

  await Promise.all(
    tx.allocations.map((a) => recalculateExpenseSettlementState(a.expenseId.toString()))
  );

  await logActivity({
    actorId,
    groupId: tx.groupId,
    entityType: 'settlement',
    entityId: tx._id,
    action: 'settlement_confirmed',
    summary: 'Confirmed settlement payment',
    metadata: { totalAmountMinor: tx.totalAmountMinor, currency: tx.currency },
  });

  await logAudit({
    actorId,
    action: 'settlement_confirmed',
    entityType: 'SettlementTransaction',
    entityId: tx._id,
    groupId: tx.groupId,
    changes: { status: 'confirmed' },
  });

  await createNotification({
    userId: tx.payerId,
    type: 'payment_confirmed',
    title: 'Payment confirmed',
    message: 'Your settlement payment has been confirmed by the recipient.',
    entityType: 'settlement',
    entityId: tx._id,
    groupId: tx.groupId,
  });

  return tx;
}

export async function cancelSettlementTransaction(
  settlementId: string,
  actorId: string,
  reason?: string
): Promise<ISettlementTransaction> {
  await connectDB();

  const tx = await SettlementTransaction.findById(settlementId);
  if (!tx) {
    throw new AppError('Settlement transaction not found', 404, 'SETTLEMENT_NOT_FOUND');
  }

  const isParticipant =
    tx.payerId.toString() === actorId || tx.recipientId.toString() === actorId;
  if (!isParticipant) {
    throw new AppError('Not authorized to cancel this settlement', 403, 'FORBIDDEN');
  }

  if (tx.status === 'confirmed') {
    throw new AppError(
      'Confirmed settlements cannot be silently cancelled',
      400,
      'CANNOT_CANCEL_CONFIRMED'
    );
  }
  if (tx.status === 'cancelled') {
    return tx;
  }

  tx.status = 'cancelled';
  tx.cancelledBy = new mongoose.Types.ObjectId(actorId);
  tx.cancelledAt = new Date();
  tx.cancellationReason = reason;
  await tx.save();

  await ExpenseSettlementAllocation.updateMany(
    { settlementTransactionId: tx._id },
    { $set: { status: 'cancelled' } }
  );

  await Promise.all(
    tx.allocations.map((a) => recalculateExpenseSettlementState(a.expenseId.toString()))
  );

  await logActivity({
    actorId,
    groupId: tx.groupId,
    entityType: 'settlement',
    entityId: tx._id,
    action: 'settlement_cancelled',
    summary: 'Cancelled pending settlement payment',
    metadata: { reason },
  });

  return tx;
}
