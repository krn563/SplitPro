import { describe, expect, it } from 'vitest';
import { calculateSplits, validatePayerAllocations } from '@/services/split.service';

describe('Split Calculation Engine', () => {
  it('splits equally with exact integer minor units and fair residual distribution', () => {
    const res = calculateSplits({
      totalAmountMinor: 10000, // ₹100.00
      currency: 'INR',
      splitType: 'equal',
      participantIds: ['u1', 'u2', 'u3'],
    });

    expect(res.allocations).toEqual([
      { userId: 'u1', amountMinor: 3334 },
      { userId: 'u2', amountMinor: 3333 },
      { userId: 'u3', amountMinor: 3333 },
    ]);
    const sum = res.allocations.reduce((s, a) => s + a.amountMinor, 0);
    expect(sum).toBe(10000);
  });

  it('validates unequal and exact splits against total', () => {
    const res = calculateSplits({
      totalAmountMinor: 120000,
      currency: 'INR',
      splitType: 'unequal',
      participantIds: ['u1', 'u2', 'u3'],
      unequalAmountsMinor: { u1: 50000, u2: 30000, u3: 40000 },
    });
    expect(res.allocations.find((a) => a.userId === 'u1')?.amountMinor).toBe(50000);

    expect(() =>
      calculateSplits({
        totalAmountMinor: 120000,
        currency: 'INR',
        splitType: 'unequal',
        participantIds: ['u1', 'u2'],
        unequalAmountsMinor: { u1: 50000, u2: 50000 },
      })
    ).toThrow(/must equal total/);
  });

  it('calculates percentage splits accurately and validates 100%', () => {
    const res = calculateSplits({
      totalAmountMinor: 100000,
      currency: 'INR',
      splitType: 'percentage',
      participantIds: ['u1', 'u2', 'u3'],
      percentages: { u1: 50, u2: 30, u3: 20 },
    });
    expect(res.allocations.map((a) => a.amountMinor)).toEqual([50000, 30000, 20000]);

    expect(() =>
      calculateSplits({
        totalAmountMinor: 100000,
        currency: 'INR',
        splitType: 'percentage',
        participantIds: ['u1', 'u2'],
        percentages: { u1: 50, u2: 40 },
      })
    ).toThrow(/100%/);
  });

  it('calculates share-based splits proportionally', () => {
    const res = calculateSplits({
      totalAmountMinor: 60000,
      currency: 'INR',
      splitType: 'shares',
      participantIds: ['u1', 'u2', 'u3'],
      shares: { u1: 2, u2: 1, u3: 3 },
    });
    expect(res.allocations.map((a) => a.amountMinor)).toEqual([20000, 10000, 30000]);
  });

  it('calculates itemized splits with quantities, shared tax, tip, and discount', () => {
    const res = calculateSplits({
      totalAmountMinor: 55000, // 40000 + 10000 + 10000 - 5000 = 55000? Wait: items=50000, tax=5000, tip=2000, discount=2000 => 55000
      currency: 'INR',
      splitType: 'itemized',
      participantIds: ['u1', 'u2'],
      items: [
        {
          name: 'Pizza',
          quantity: 2,
          unitPriceMinor: 20000,
          assignedUserIds: ['u1', 'u2'],
        },
        {
          name: 'Pasta',
          quantity: 1,
          unitPriceMinor: 10000,
          assignedUserIds: ['u2'],
        },
      ],
      taxMinor: 5000,
      tipMinor: 2000,
      discountMinor: 2000,
    });

    // Items: u1=20000, u2=30000 (sum=50000). Shared adj = +5000 => u1: +2000, u2: +3000
    expect(res.allocations).toEqual([
      { userId: 'u1', amountMinor: 22000 },
      { userId: 'u2', amountMinor: 33000 },
    ]);
  });

  it('validates multiple payer allocations match total amount', () => {
    expect(() =>
      validatePayerAllocations(100000, [
        { userId: 'u1', amountMinor: 60000 },
        { userId: 'u2', amountMinor: 40000 },
      ])
    ).not.toThrow();

    expect(() =>
      validatePayerAllocations(100000, [
        { userId: 'u1', amountMinor: 60000 },
        { userId: 'u2', amountMinor: 30000 },
      ])
    ).toThrow(/PAYER_SUM_MISMATCH|must equal/);
  });
});
