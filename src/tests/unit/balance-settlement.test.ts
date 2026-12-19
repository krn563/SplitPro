import { describe, expect, it } from 'vitest';
import {
  computeExpensePairwiseDebts,
  computeGroupNetBalances,
  simplifyDebts,
} from '@/services/balance.service';
import { allocateSettlementAmount } from '@/services/settlement-allocation.service';

describe('Balance Calculation, Debt Simplification & Settlement Allocation', () => {
  it('computes pairwise debts for single and multiple payers', () => {
    const debts = computeExpensePairwiseDebts({
      _id: 'exp1',
      title: 'Team Dinner',
      expenseDate: new Date('2026-12-01'),
      totalAmountMinor: 100000, // ₹1,000
      currency: 'INR',
      payerAllocations: [
        { userId: 'A', amountMinor: 60000 },
        { userId: 'B', amountMinor: 40000 },
      ],
      participantAllocations: [
        { userId: 'A', amountMinor: 25000 },
        { userId: 'B', amountMinor: 25000 },
        { userId: 'C', amountMinor: 50000 },
      ],
      status: 'active',
      settlementStatus: 'unpaid',
    });

    // Net: A = +35000, B = +15000, C = -50000
    expect(debts).toHaveLength(2);
    expect(debts[0]).toMatchObject({
      debtorId: 'C',
      creditorId: 'A',
      originalDebtMinor: 35000,
      remainingMinor: 35000,
    });
    expect(debts[1]).toMatchObject({
      debtorId: 'C',
      creditorId: 'B',
      originalDebtMinor: 15000,
      remainingMinor: 15000,
    });
  });

  it('simplifies circular debts deterministically', () => {
    // A owes B 500, B owes C 300, C owes A 200
    // Net: A = -500 + 200 = -300; B = +500 - 300 = +200; C = +300 - 200 = +100
    const net = new Map<string, number>([
      ['A', -30000],
      ['B', 20000],
      ['C', 10000],
    ]);

    const plan = simplifyDebts(net, 'INR');
    expect(plan).toEqual([
      { fromUserId: 'A', toUserId: 'B', amountMinor: 20000, currency: 'INR' },
      { fromUserId: 'A', toUserId: 'C', amountMinor: 10000, currency: 'INR' },
    ]);
  });

  it('accounts for confirmed settlements in group net balances', () => {
    const expenses = [
      {
        _id: 'e1',
        title: 'Dinner',
        expenseDate: new Date('2026-12-01'),
        totalAmountMinor: 150000,
        currency: 'INR' as const,
        payerAllocations: [{ userId: 'A', amountMinor: 150000 }],
        participantAllocations: [
          { userId: 'A', amountMinor: 50000 },
          { userId: 'B', amountMinor: 50000 },
          { userId: 'C', amountMinor: 50000 },
        ],
        status: 'active' as const,
        settlementStatus: 'partially_paid',
      },
    ];

    const allocations = [
      {
        expenseId: 'e1',
        payerId: 'B',
        recipientId: 'A',
        amountMinor: 20000,
        status: 'confirmed' as const,
      },
    ];

    const balances = computeGroupNetBalances(expenses, allocations, 'INR');
    expect(balances.get('A')).toBe(80000);
    expect(balances.get('B')).toBe(-30000);
    expect(balances.get('C')).toBe(-50000);
  });

  it('allocates combined settlements chronologically and blocks overpayment', () => {
    const outputs = allocateSettlementAmount(
      60000,
      [
        { expenseId: 'e1', outstandingMinor: 50000, createdAt: new Date('2026-12-01') },
        { expenseId: 'e2', outstandingMinor: 30000, createdAt: new Date('2026-12-02') },
        { expenseId: 'e3', outstandingMinor: 20000, createdAt: new Date('2026-12-03') },
      ],
      'chronological'
    );

    expect(outputs).toEqual([
      {
        expenseId: 'e1',
        amountMinor: 50000,
        previousOutstandingAmountMinor: 50000,
        remainingOutstandingAmountMinor: 0,
        allocationStatus: 'full',
      },
      {
        expenseId: 'e2',
        amountMinor: 10000,
        previousOutstandingAmountMinor: 30000,
        remainingOutstandingAmountMinor: 20000,
        allocationStatus: 'partial',
      },
    ]);

    expect(() =>
      allocateSettlementAmount(120000, [
        { expenseId: 'e1', outstandingMinor: 50000, createdAt: new Date('2026-12-01') },
      ])
    ).toThrow(/exceeds total outstanding debt/);
  });

  it('supports manual per-expense allocations in combined settlements', () => {
    const outputs = allocateSettlementAmount(
      40000,
      [
        { expenseId: 'e1', outstandingMinor: 50000, createdAt: new Date('2026-12-01') },
        { expenseId: 'e2', outstandingMinor: 30000, createdAt: new Date('2026-12-02') },
      ],
      'manual',
      { e1: 15000, e2: 25000 }
    );

    expect(outputs).toHaveLength(2);
    expect(outputs[0]).toMatchObject({ expenseId: 'e1', amountMinor: 15000, allocationStatus: 'partial' });
    expect(outputs[1]).toMatchObject({ expenseId: 'e2', amountMinor: 25000, allocationStatus: 'partial' });
  });
});
