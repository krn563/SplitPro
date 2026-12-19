import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { User } from '@/models/User';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { createGroupExpense } from '@/services/expense.service';
import {
  cancelSettlementTransaction,
  confirmSettlementTransaction,
  getDailyConsolidationSuggestions,
  getExpenseDebtsWithAllocations,
  recordCombinedSettlement,
  recordSingleExpenseSettlement,
} from '@/services/settlement.service';
import { computeGroupNetBalances, simplifyDebts } from '@/services/balance.service';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

describe('SplitPro End-to-End Financial Persistence & Settlement Integration', () => {
  async function setupGroupWithThreeUsers() {
    const [alice, bob, charlie] = await User.create([
      { name: 'Alice', username: 'alice', email: 'alice@test.com', passwordHash: 'hash' },
      { name: 'Bob', username: 'bob', email: 'bob@test.com', passwordHash: 'hash' },
      { name: 'Charlie', username: 'charlie', email: 'charlie@test.com', passwordHash: 'hash' },
    ]);

    const group = await Group.create({
      name: 'Goa Trip',
      category: 'trip',
      ownerId: alice._id,
      defaultCurrency: 'INR',
    });

    await GroupMember.create([
      { groupId: group._id, userId: alice._id, role: 'owner', status: 'active' },
      { groupId: group._id, userId: bob._id, role: 'member', status: 'active' },
      { groupId: group._id, userId: charlie._id, role: 'member', status: 'active' },
    ]);

    return { alice, bob, charlie, group };
  }

  it('supports individual expense settlement, partial payments, confirmation, and cancellation', async () => {
    const { alice, bob, charlie, group } = await setupGroupWithThreeUsers();
    const gid = group._id.toString();
    const aId = alice._id.toString();
    const bId = bob._id.toString();
    const cId = charlie._id.toString();

    // Dinner: ₹1,500 paid by Alice, split equally (₹500 each)
    const dinner = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Dinner',
      totalAmountMinor: 150000,
      currency: 'INR',
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 150000 }],
      participantIds: [aId, bId, cId],
    });

    // Bob makes a partial payment of ₹200 (20000 minor)
    const partialTx = await recordSingleExpenseSettlement({
      expenseId: dinner._id.toString(),
      payerId: bId,
      recipientId: aId,
      amountMinor: 20000,
      paymentMethod: 'upi',
      createdBy: bId,
    });
    expect(partialTx.transactionType).toBe('partial');
    expect(partialTx.status).toBe('pending');

    // Confirm Bob's partial payment
    await confirmSettlementTransaction(partialTx._id.toString(), aId);

    const updatedDinner = await Expense.findById(dinner._id);
    expect(updatedDinner?.settlementStatus).toBe('partially_paid');
    expect(updatedDinner?.settledAmountMinor).toBe(20000);

    // Check Bob's remaining debt on Dinner is ₹300 (30000 minor)
    const debtsAfterPartial = await getExpenseDebtsWithAllocations(dinner._id.toString());
    const bobDebt = debtsAfterPartial.find((d) => d.debtorId === bId);
    expect(bobDebt?.remainingMinor).toBe(30000);

    // Charlie records ₹500 then cancels before confirmation -> debt must be restored
    const charlieTx = await recordSingleExpenseSettlement({
      expenseId: dinner._id.toString(),
      payerId: cId,
      recipientId: aId,
      amountMinor: 50000,
      paymentMethod: 'cash',
      createdBy: cId,
    });
    await cancelSettlementTransaction(charlieTx._id.toString(), cId, 'Paid wrong amount');

    const debtsAfterCancel = await getExpenseDebtsWithAllocations(dinner._id.toString());
    const charlieDebt = debtsAfterCancel.find((d) => d.debtorId === cId);
    expect(charlieDebt?.availableToPayMinor).toBe(50000);
  });

  it('consolidates multiple daily expenses into a single combined settlement and reconciles balances', async () => {
    const { alice, bob, group } = await setupGroupWithThreeUsers();
    const gid = group._id.toString();
    const aId = alice._id.toString();
    const bId = bob._id.toString();
    const sameDay = new Date('2026-12-10T12:00:00Z');

    // Alice pays for 4 expenses on the same day, split 50/50 with Bob
    // Breakfast 300 (Bob owes 150), Lunch 500 (Bob owes 250), Taxi 200 (Bob owes 100), Dinner 600 (Bob owes 300)
    // Total Bob owes Alice = 800 INR (80000 minor)
    const e1 = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Breakfast',
      totalAmountMinor: 30000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 30000 }],
      participantIds: [aId, bId],
    });
    const e2 = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Lunch',
      totalAmountMinor: 50000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 50000 }],
      participantIds: [aId, bId],
    });
    const e3 = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Taxi',
      totalAmountMinor: 20000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Transport',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 20000 }],
      participantIds: [aId, bId],
    });
    const e4 = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Dinner',
      totalAmountMinor: 60000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 60000 }],
      participantIds: [aId, bId],
    });

    const suggestions = await getDailyConsolidationSuggestions(gid, bId);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].expenseCount).toBe(4);
    expect(suggestions[0].totalAmountMinor).toBe(80000);

    // Bob records ONE combined payment of ₹800
    const combinedTx = await recordCombinedSettlement({
      groupId: gid,
      payerId: bId,
      recipientId: aId,
      totalAmountMinor: 80000,
      expenseIds: [
        e1._id.toString(),
        e2._id.toString(),
        e3._id.toString(),
        e4._id.toString(),
      ],
      allocationMode: 'chronological',
      paymentMethod: 'upi',
      paymentReference: 'UPI-REF-800',
      createdBy: bId,
    });

    expect(combinedTx.transactionType).toBe('combined');
    expect(combinedTx.allocations).toHaveLength(4);

    // Alice confirms the combined transaction
    await confirmSettlementTransaction(combinedTx._id.toString(), aId);

    const expenses = await Expense.find({ groupId: gid, status: 'active' }).lean();
    expect(expenses.every((e) => e.settlementStatus === 'fully_paid')).toBe(true);

    const allocations = await ExpenseSettlementAllocation.find({
      groupId: gid,
      status: 'confirmed',
    }).lean();
    expect(allocations).toHaveLength(4);

    const netBalances = computeGroupNetBalances(expenses, allocations, 'INR');
    const simplified = simplifyDebts(netBalances, 'INR');
    expect(simplified).toEqual([]);
    expect(netBalances.get(aId)).toBe(0);
    expect(netBalances.get(bId)).toBe(0);

    const savedTx = await SettlementTransaction.findById(combinedTx._id).lean();
    expect(savedTx?.status).toBe('confirmed');
  });
});
