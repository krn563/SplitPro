import { AppError } from '@/lib/api/response';
import type {
  ParticipantAllocation,
  PayerAllocation,
  SplitCalculationInput,
  SplitCalculationResult,
} from '@/types';

/**
 * Distributes an integer total proportionally across weights using largest-remainder
 * (Hamilton) method so that the sum of allocations ALWAYS equals totalMinor exactly.
 */
function distributeProportionally(
  totalMinor: number,
  entries: Array<{ userId: string; weight: number }>
): Map<string, number> {
  if (entries.length === 0) {
    throw new AppError('At least one participant is required for splitting', 400, 'EMPTY_PARTICIPANTS');
  }

  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) {
    throw new AppError('Total split weight must be greater than zero', 400, 'INVALID_SPLIT_WEIGHTS');
  }

  const exactShares = entries.map((e, index) => {
    const raw = (totalMinor * e.weight) / totalWeight;
    const floored = Math.floor(raw);
    return {
      userId: e.userId,
      floored,
      remainder: raw - floored,
      index,
    };
  });

  const allocatedSum = exactShares.reduce((s, item) => s + item.floored, 0);
  let residual = totalMinor - allocatedSum;

  // Deterministic tie-breaking: largest remainder first, then original order
  const sortedForResidual = [...exactShares].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-12) {
      return b.remainder - a.remainder;
    }
    return a.index - b.index;
  });

  const result = new Map<string, number>();
  for (const item of exactShares) {
    result.set(item.userId, item.floored);
  }

  for (let i = 0; i < residual; i++) {
    const target = sortedForResidual[i % sortedForResidual.length];
    result.set(target.userId, (result.get(target.userId) ?? 0) + 1);
  }

  return result;
}

export function validatePayerAllocations(
  totalAmountMinor: number,
  payerAllocations: PayerAllocation[]
): void {
  if (payerAllocations.length === 0) {
    throw new AppError('At least one payer is required', 400, 'NO_PAYERS');
  }
  const sum = payerAllocations.reduce((acc, p) => acc + p.amountMinor, 0);
  if (sum !== totalAmountMinor) {
    throw new AppError(
      `Payer contributions (${sum}) must equal total expense amount (${totalAmountMinor})`,
      400,
      'PAYER_SUM_MISMATCH'
    );
  }
}

export function calculateSplits(input: SplitCalculationInput): SplitCalculationResult {
  const {
    totalAmountMinor,
    currency,
    splitType,
    participantIds,
    unequalAmountsMinor,
    percentages,
    shares,
    items,
    taxMinor = 0,
    tipMinor = 0,
    discountMinor = 0,
  } = input;

  if (!Number.isInteger(totalAmountMinor) || totalAmountMinor <= 0) {
    throw new AppError(
      'totalAmountMinor must be a positive integer',
      400,
      'INVALID_TOTAL_AMOUNT'
    );
  }

  const uniqueParticipants = Array.from(new Set(participantIds));
  if (uniqueParticipants.length === 0) {
    throw new AppError('At least one participant is required', 400, 'NO_PARTICIPANTS');
  }

  let allocations: ParticipantAllocation[] = [];

  switch (splitType) {
    case 'equal': {
      const dist = distributeProportionally(
        totalAmountMinor,
        uniqueParticipants.map((userId) => ({ userId, weight: 1 }))
      );
      allocations = uniqueParticipants.map((userId) => ({
        userId,
        amountMinor: dist.get(userId) ?? 0,
      }));
      break;
    }

    case 'unequal':
    case 'exact': {
      if (!unequalAmountsMinor) {
        throw new AppError(
          `unequalAmountsMinor is required for ${splitType} split`,
          400,
          'MISSING_AMOUNTS'
        );
      }
      let sum = 0;
      allocations = uniqueParticipants.map((userId) => {
        const amt = unequalAmountsMinor[userId] ?? 0;
        if (!Number.isInteger(amt) || amt < 0) {
          throw new AppError(
            `Invalid amount for participant ${userId}`,
            400,
            'INVALID_PARTICIPANT_AMOUNT'
          );
        }
        sum += amt;
        return { userId, amountMinor: amt };
      });
      if (sum !== totalAmountMinor) {
        throw new AppError(
          `Split amounts (${sum}) must equal total expense amount (${totalAmountMinor})`,
          400,
          'SPLIT_SUM_MISMATCH'
        );
      }
      break;
    }

    case 'percentage': {
      if (!percentages) {
        throw new AppError('percentages map is required for percentage split', 400, 'MISSING_PERCENTAGES');
      }
      const totalPct = uniqueParticipants.reduce((s, id) => s + (percentages[id] ?? 0), 0);
      if (Math.abs(totalPct - 100) > 0.01) {
        throw new AppError(
          `Percentages must sum to 100% (got ${totalPct}%)`,
          400,
          'PERCENTAGE_SUM_MISMATCH'
        );
      }
      const dist = distributeProportionally(
        totalAmountMinor,
        uniqueParticipants.map((userId) => ({ userId, weight: percentages[userId] ?? 0 }))
      );
      allocations = uniqueParticipants.map((userId) => ({
        userId,
        amountMinor: dist.get(userId) ?? 0,
        percentage: percentages[userId] ?? 0,
      }));
      break;
    }

    case 'shares': {
      if (!shares) {
        throw new AppError('shares map is required for share-based split', 400, 'MISSING_SHARES');
      }
      const dist = distributeProportionally(
        totalAmountMinor,
        uniqueParticipants.map((userId) => {
          const w = shares[userId] ?? 0;
          if (w < 0) {
            throw new AppError(`Negative share for ${userId}`, 400, 'INVALID_SHARE');
          }
          return { userId, weight: w };
        })
      );
      allocations = uniqueParticipants.map((userId) => ({
        userId,
        amountMinor: dist.get(userId) ?? 0,
        shares: shares[userId] ?? 0,
      }));
      break;
    }

    case 'itemized': {
      if (!items || items.length === 0) {
        throw new AppError('items array is required for itemized split', 400, 'MISSING_ITEMS');
      }
      const userSubtotals = new Map<string, number>();
      for (const id of uniqueParticipants) {
        userSubtotals.set(id, 0);
      }

      let itemsNetTotal = 0;
      for (const item of items) {
        const lineTotal =
          item.quantity * item.unitPriceMinor + (item.taxMinor ?? 0) - (item.discountMinor ?? 0);
        if (lineTotal < 0) {
          throw new AppError(`Item "${item.name}" has negative net total`, 400, 'INVALID_ITEM_TOTAL');
        }
        itemsNetTotal += lineTotal;
        const assignees = Array.from(new Set(item.assignedUserIds));
        const itemDist = distributeProportionally(
          lineTotal,
          assignees.map((userId) => ({ userId, weight: 1 }))
        );
        for (const [uid, amt] of itemDist.entries()) {
          userSubtotals.set(uid, (userSubtotals.get(uid) ?? 0) + amt);
        }
      }

      // Distribute shared tax + tip - discount proportionally to item subtotals
      const sharedAdjustment = taxMinor + tipMinor - discountMinor;
      const expectedTotal = itemsNetTotal + sharedAdjustment;
      if (expectedTotal !== totalAmountMinor) {
        throw new AppError(
          `Itemized total (${expectedTotal}) does not match expense total (${totalAmountMinor})`,
          400,
          'ITEMIZED_TOTAL_MISMATCH'
        );
      }

      if (sharedAdjustment !== 0) {
        const weights = uniqueParticipants.map((userId) => ({
          userId,
          weight: userSubtotals.get(userId) ?? 0,
        }));
        const sign = sharedAdjustment >= 0 ? 1 : -1;
        const adjDist = distributeProportionally(Math.abs(sharedAdjustment), weights);
        for (const uid of uniqueParticipants) {
          userSubtotals.set(uid, (userSubtotals.get(uid) ?? 0) + sign * (adjDist.get(uid) ?? 0));
        }
      }

      allocations = uniqueParticipants.map((userId) => ({
        userId,
        amountMinor: userSubtotals.get(userId) ?? 0,
      }));
      break;
    }

    case 'custom': {
      // Supports fixed overrides + proportional distribution of remaining amount
      const fixedMap = unequalAmountsMinor ?? {};
      let fixedSum = 0;
      const remainingParticipants: Array<{ userId: string; weight: number }> = [];

      for (const userId of uniqueParticipants) {
        if (fixedMap[userId] !== undefined) {
          fixedSum += fixedMap[userId];
        } else {
          remainingParticipants.push({
            userId,
            weight: shares?.[userId] ?? percentages?.[userId] ?? 1,
          });
        }
      }

      if (fixedSum > totalAmountMinor) {
        throw new AppError(
          `Fixed custom amounts (${fixedSum}) exceed total (${totalAmountMinor})`,
          400,
          'CUSTOM_SPLIT_OVERFLOW'
        );
      }

      const remaining = totalAmountMinor - fixedSum;
      const remDist =
        remainingParticipants.length > 0
          ? distributeProportionally(remaining, remainingParticipants)
          : new Map<string, number>();

      if (remainingParticipants.length === 0 && remaining !== 0) {
        throw new AppError(
          `Fixed custom amounts (${fixedSum}) do not equal total (${totalAmountMinor})`,
          400,
          'CUSTOM_SPLIT_MISMATCH'
        );
      }

      allocations = uniqueParticipants.map((userId) => ({
        userId,
        amountMinor:
          fixedMap[userId] !== undefined ? fixedMap[userId] : (remDist.get(userId) ?? 0),
      }));
      break;
    }
  }

  const finalSum = allocations.reduce((s, a) => s + a.amountMinor, 0);
  if (finalSum !== totalAmountMinor) {
    throw new AppError(
      `Internal split reconciliation failed: ${finalSum} !== ${totalAmountMinor}`,
      500,
      'SPLIT_RECONCILIATION_ERROR'
    );
  }

  return {
    allocations,
    totalAmountMinor,
    currency,
    splitType,
  };
}
