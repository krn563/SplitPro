import type { CurrencyCode, SimplifiedTransfer } from '@/types';
import { convertMinorAmount } from '@/lib/currency';

type IdRef = string | { _id?: { toString(): string }; toString(): string };

function extractId(ref: IdRef): string {
  if (typeof ref === 'string') return ref;
  if (ref && typeof ref === 'object' && '_id' in ref && ref._id) {
    return ref._id.toString();
  }
  return ref.toString();
}

export interface ExpenseLike {
  _id: { toString(): string };
  title: string;
  expenseDate: Date;
  totalAmountMinor: number;
  currency: CurrencyCode;
  groupCurrencyAmountMinor?: number;
  exchangeRateUsed?: number;
  payerAllocations: Array<{ userId: IdRef; amountMinor: number }>;
  participantAllocations: Array<{
    userId: IdRef;
    amountMinor: number;
    settledAmountMinor?: number;
  }>;
  status: 'active' | 'deleted';
  approvalStatus?: string;
  settlementStatus: string;
}

export interface AllocationLike {
  expenseId: { toString(): string };
  payerId: { toString(): string };
  recipientId: { toString(): string };
  amountMinor: number;
  status: 'pending' | 'confirmed' | 'cancelled' | 'disputed';
}

export interface ExpensePairwiseDebt {
  expenseId: string;
  title: string;
  expenseDate: Date;
  currency: CurrencyCode;
  debtorId: string;
  creditorId: string;
  originalDebtMinor: number;
  confirmedPaidMinor: number;
  pendingPaidMinor: number;
  remainingMinor: number;
  availableToPayMinor: number;
}

/**
 * Computes exact pairwise debts for a single active expense.
 * Handles single payer, multiple payers, and payers who are not participants.
 */
export function computeExpensePairwiseDebts(
  expense: ExpenseLike,
  allocations: AllocationLike[] = []
): ExpensePairwiseDebt[] {
  if (
    expense.status === 'deleted' ||
    (expense.approvalStatus && expense.approvalStatus !== 'approved')
  ) {
    return [];
  }

  const expenseId = expense._id.toString();
  const netByUser = new Map<string, number>();

  for (const payer of expense.payerAllocations) {
    const uid = extractId(payer.userId);
    netByUser.set(uid, (netByUser.get(uid) ?? 0) + payer.amountMinor);
  }

  for (const part of expense.participantAllocations) {
    const uid = extractId(part.userId);
    netByUser.set(uid, (netByUser.get(uid) ?? 0) - part.amountMinor);
  }

  const debtors: Array<{ userId: string; amount: number }> = [];
  const creditors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, net] of netByUser.entries()) {
    if (net < 0) debtors.push({ userId, amount: -net });
    else if (net > 0) creditors.push({ userId, amount: net });
  }

  // Deterministic ordering
  debtors.sort((a, b) => a.userId.localeCompare(b.userId));
  creditors.sort((a, b) => a.userId.localeCompare(b.userId));

  // Index existing settlement allocations by (payerId -> recipientId)
  const confirmedMap = new Map<string, number>();
  const pendingMap = new Map<string, number>();

  for (const alloc of allocations) {
    if (alloc.expenseId.toString() !== expenseId) continue;
    const key = `${alloc.payerId.toString()}->${alloc.recipientId.toString()}`;
    if (alloc.status === 'confirmed') {
      confirmedMap.set(key, (confirmedMap.get(key) ?? 0) + alloc.amountMinor);
    } else if (alloc.status === 'pending') {
      pendingMap.set(key, (pendingMap.get(key) ?? 0) + alloc.amountMinor);
    }
  }

  const debts: ExpensePairwiseDebt[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    const transfer = Math.min(debtor.amount, creditor.amount);

    if (transfer > 0) {
      const key = `${debtor.userId}->${creditor.userId}`;
      const confirmedPaidMinor = confirmedMap.get(key) ?? 0;
      const pendingPaidMinor = pendingMap.get(key) ?? 0;
      const remainingMinor = Math.max(0, transfer - confirmedPaidMinor);
      const availableToPayMinor = Math.max(0, transfer - confirmedPaidMinor - pendingPaidMinor);

      debts.push({
        expenseId,
        title: expense.title,
        expenseDate: expense.expenseDate,
        currency: expense.currency,
        debtorId: debtor.userId,
        creditorId: creditor.userId,
        originalDebtMinor: transfer,
        confirmedPaidMinor,
        pendingPaidMinor,
        remainingMinor,
        availableToPayMinor,
      });
    }

    debtor.amount -= transfer;
    creditor.amount -= transfer;
    if (debtor.amount === 0) di++;
    if (creditor.amount === 0) ci++;
  }

  return debts;
}

/**
 * Computes net balances across a group in the group's default currency,
 * accounting for all active expenses and confirmed settlements.
 */
export function computeGroupNetBalances(
  expenses: ExpenseLike[],
  allocations: AllocationLike[],
  groupCurrency: CurrencyCode
): Map<string, number> {
  const balances = new Map<string, number>();

  for (const exp of expenses) {
    if (
      exp.status === 'deleted' ||
      (exp.approvalStatus && exp.approvalStatus !== 'approved')
    ) {
      continue;
    }

    const rate =
      exp.currency === groupCurrency ? 1 : (exp.exchangeRateUsed ?? undefined);

    for (const payer of exp.payerAllocations) {
      const uid = extractId(payer.userId);
      const { convertedMinor } = convertMinorAmount(
        payer.amountMinor,
        exp.currency,
        groupCurrency,
        rate
      );
      balances.set(uid, (balances.get(uid) ?? 0) + convertedMinor);
    }

    for (const part of exp.participantAllocations) {
      const uid = extractId(part.userId);
      const { convertedMinor } = convertMinorAmount(
        part.amountMinor,
        exp.currency,
        groupCurrency,
        rate
      );
      balances.set(uid, (balances.get(uid) ?? 0) - convertedMinor);
    }
  }

  // Confirmed settlements increase payer's net balance (debt paid) and decrease recipient's net balance (credit received)
  const expenseMap = new Map(expenses.map((e) => [e._id.toString(), e]));
  for (const alloc of allocations) {
    if (alloc.status !== 'confirmed') continue;
    const exp = expenseMap.get(alloc.expenseId.toString());
    if (!exp || exp.status === 'deleted') continue;

    const rate =
      exp.currency === groupCurrency ? 1 : (exp.exchangeRateUsed ?? undefined);
    const { convertedMinor } = convertMinorAmount(
      alloc.amountMinor,
      exp.currency,
      groupCurrency,
      rate
    );

    const payerId = alloc.payerId.toString();
    const recipientId = alloc.recipientId.toString();
    balances.set(payerId, (balances.get(payerId) ?? 0) + convertedMinor);
    balances.set(recipientId, (balances.get(recipientId) ?? 0) - convertedMinor);
  }

  return balances;
}

/**
 * Smart Debt Simplification Engine:
 * Given net balances per user, produces a minimal deterministic set of transfers
 * to settle all debts (greedy matching of largest debtor to largest creditor).
 */
export function simplifyDebts(
  netBalances: Map<string, number>,
  currency: CurrencyCode
): SimplifiedTransfer[] {
  const debtors: Array<{ userId: string; amount: number }> = [];
  const creditors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, balance] of netBalances.entries()) {
    if (balance < 0) debtors.push({ userId, amount: -balance });
    else if (balance > 0) creditors.push({ userId, amount: balance });
  }

  // Sort descending by amount, then deterministically by userId
  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const transfers: SimplifiedTransfer[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    const amountMinor = Math.min(debtor.amount, creditor.amount);

    if (amountMinor > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountMinor,
        currency,
      });
    }

    debtor.amount -= amountMinor;
    creditor.amount -= amountMinor;

    if (debtor.amount === 0) di++;
    if (creditor.amount === 0) ci++;
  }

  return transfers;
}
