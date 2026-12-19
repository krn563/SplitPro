import { AppError } from '@/lib/api/response';
import type { SettlementAllocationInput, SettlementAllocationOutput } from '@/types';

/**
 * Pure deterministic Settlement Allocation Engine.
 * Supports:
 * - Chronological allocation across multiple expenses
 * - Manual per-expense allocation
 * - Partial and full allocations
 * - Strict validation that allocations never exceed outstanding debt
 */
export function allocateSettlementAmount(
  totalPaymentMinor: number,
  expenses: SettlementAllocationInput[],
  mode: 'chronological' | 'manual' = 'chronological',
  manualAllocations?: Record<string, number>
): SettlementAllocationOutput[] {
  if (!Number.isInteger(totalPaymentMinor) || totalPaymentMinor <= 0) {
    throw new AppError(
      'Payment amount must be a positive integer',
      400,
      'INVALID_PAYMENT_AMOUNT'
    );
  }

  if (expenses.length === 0) {
    throw new AppError('At least one expense must be selected', 400, 'NO_EXPENSES_SELECTED');
  }

  const totalOutstanding = expenses.reduce((sum, e) => sum + e.outstandingMinor, 0);
  if (totalPaymentMinor > totalOutstanding) {
    throw new AppError(
      `Payment amount (${totalPaymentMinor}) exceeds total outstanding debt (${totalOutstanding})`,
      400,
      'OVERPAYMENT_NOT_ALLOWED'
    );
  }

  if (mode === 'manual') {
    if (!manualAllocations) {
      throw new AppError(
        'manualAllocations is required when allocationMode is manual',
        400,
        'MISSING_MANUAL_ALLOCATIONS'
      );
    }

    let sumAllocated = 0;
    const outputs: SettlementAllocationOutput[] = [];

    for (const exp of expenses) {
      const amt = manualAllocations[exp.expenseId] ?? 0;
      if (!Number.isInteger(amt) || amt < 0) {
        throw new AppError(
          `Invalid manual allocation for expense ${exp.expenseId}`,
          400,
          'INVALID_MANUAL_ALLOCATION'
        );
      }
      if (amt > exp.outstandingMinor) {
        throw new AppError(
          `Allocation (${amt}) exceeds outstanding amount (${exp.outstandingMinor}) for expense ${exp.expenseId}`,
          400,
          'ALLOCATION_EXCEEDS_DEBT'
        );
      }
      sumAllocated += amt;
      if (amt > 0) {
        const remaining = exp.outstandingMinor - amt;
        outputs.push({
          expenseId: exp.expenseId,
          amountMinor: amt,
          previousOutstandingAmountMinor: exp.outstandingMinor,
          remainingOutstandingAmountMinor: remaining,
          allocationStatus: remaining === 0 ? 'full' : 'partial',
        });
      }
    }

    if (sumAllocated !== totalPaymentMinor) {
      throw new AppError(
        `Manual allocations (${sumAllocated}) must equal total payment (${totalPaymentMinor})`,
        400,
        'MANUAL_ALLOCATION_MISMATCH'
      );
    }

    return outputs;
  }

  // Chronological order (oldest first, deterministic tie-break by expenseId)
  const sorted = [...expenses].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.expenseId.localeCompare(b.expenseId)
  );

  let remainingPayment = totalPaymentMinor;
  const outputs: SettlementAllocationOutput[] = [];

  for (const exp of sorted) {
    if (remainingPayment <= 0) break;
    if (exp.outstandingMinor <= 0) continue;

    const allocate = Math.min(remainingPayment, exp.outstandingMinor);
    const remainingDebt = exp.outstandingMinor - allocate;

    outputs.push({
      expenseId: exp.expenseId,
      amountMinor: allocate,
      previousOutstandingAmountMinor: exp.outstandingMinor,
      remainingOutstandingAmountMinor: remainingDebt,
      allocationStatus: remainingDebt === 0 ? 'full' : 'partial',
    });

    remainingPayment -= allocate;
  }

  return outputs;
}
