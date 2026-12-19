import { connectDB, disconnectDB } from '../lib/db/connection';
import { hashPassword } from '../lib/auth/session';
import { User } from '../models/User';
import { Group } from '../models/Group';
import { GroupMember } from '../models/GroupMember';
import { createGroupExpense } from '../services/expense.service';
import {
  confirmSettlementTransaction,
  recordCombinedSettlement,
  recordSingleExpenseSettlement,
} from '../services/settlement.service';
import { PersonalExpense } from '../models/PersonalExpense';
import { Budget } from '../models/Budget';

async function seed() {
  await connectDB();
  console.log('Seeding SplitPro demo data...');

  const passwordHash = await hashPassword('DemoPass123!');

  const [alice, bob, charlie, admin] = await Promise.all([
    User.findOneAndUpdate(
      { email: 'alice@splitpro.demo' },
      {
        $setOnInsert: {
          name: 'Alice Demo',
          username: 'alice_demo',
          email: 'alice@splitpro.demo',
          passwordHash,
          preferredCurrency: 'INR',
          emailVerified: true,
        },
      },
      { upsert: true, new: true }
    ),
    User.findOneAndUpdate(
      { email: 'bob@splitpro.demo' },
      {
        $setOnInsert: {
          name: 'Bob Demo',
          username: 'bob_demo',
          email: 'bob@splitpro.demo',
          passwordHash,
          preferredCurrency: 'INR',
          emailVerified: true,
        },
      },
      { upsert: true, new: true }
    ),
    User.findOneAndUpdate(
      { email: 'charlie@splitpro.demo' },
      {
        $setOnInsert: {
          name: 'Charlie Demo',
          username: 'charlie_demo',
          email: 'charlie@splitpro.demo',
          passwordHash,
          preferredCurrency: 'INR',
          emailVerified: true,
        },
      },
      { upsert: true, new: true }
    ),
    User.findOneAndUpdate(
      { email: 'admin@splitpro.demo' },
      {
        $setOnInsert: {
          name: 'SplitPro Admin',
          username: 'splitpro_admin',
          email: 'admin@splitpro.demo',
          passwordHash,
          role: 'admin',
          preferredCurrency: 'INR',
          emailVerified: true,
        },
      },
      { upsert: true, new: true }
    ),
  ]);

  let group = await Group.findOne({ name: 'Goa Weekend Trip (Demo)', ownerId: alice._id });
  if (!group) {
    group = await Group.create({
      name: 'Goa Weekend Trip (Demo)',
      description: 'Demo trip with partial and combined settlements',
      category: 'trip',
      ownerId: alice._id,
      defaultCurrency: 'INR',
    });

    await GroupMember.create([
      { groupId: group._id, userId: alice._id, role: 'owner', status: 'active' },
      { groupId: group._id, userId: bob._id, role: 'member', status: 'active' },
      { groupId: group._id, userId: charlie._id, role: 'member', status: 'active' },
    ]);

    const gid = group._id.toString();
    const aId = alice._id.toString();
    const bId = bob._id.toString();
    const cId = charlie._id.toString();

    const dinner = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Beach Shack Dinner',
      totalAmountMinor: 150000,
      currency: 'INR',
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 150000 }],
      participantIds: [aId, bId, cId],
    });

    const partial = await recordSingleExpenseSettlement({
      expenseId: dinner._id.toString(),
      payerId: bId,
      recipientId: aId,
      amountMinor: 20000,
      paymentMethod: 'upi',
      createdBy: bId,
    });
    await confirmSettlementTransaction(partial._id.toString(), aId);

    const sameDay = new Date();
    const taxi = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Airport Taxi',
      totalAmountMinor: 60000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Transport',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 60000 }],
      participantIds: [aId, bId],
    });

    const lunch = await createGroupExpense({
      groupId: gid,
      actorId: aId,
      title: 'Cafe Lunch',
      totalAmountMinor: 40000,
      currency: 'INR',
      expenseDate: sameDay,
      categoryName: 'Food',
      splitType: 'equal',
      payerAllocations: [{ userId: aId, amountMinor: 40000 }],
      participantIds: [aId, bId],
    });

    await recordCombinedSettlement({
      groupId: gid,
      payerId: bId,
      recipientId: aId,
      totalAmountMinor: 50000,
      expenseIds: [taxi._id.toString(), lunch._id.toString()],
      allocationMode: 'chronological',
      paymentMethod: 'upi',
      paymentReference: 'DEMO-UPI-500',
      createdBy: bId,
    });

    await PersonalExpense.create({
      userId: alice._id,
      type: 'expense',
      title: 'Morning Coffee',
      amountMinor: 25000,
      currency: 'INR',
      categoryName: 'Food',
    });

    const now = new Date();
    await Budget.create({
      userId: alice._id,
      scope: 'personal',
      name: 'Monthly Food Budget',
      amountMinor: 1000000,
      currency: 'INR',
      categoryName: 'Food',
      startDate: new Date(now.getFullYear(), now.getMonth(), 1),
      endDate: new Date(now.getFullYear(), now.getMonth() + 1, 0),
      period: 'monthly',
    });
  }

  console.log('Seed completed! Demo login: alice@splitpro.demo / DemoPass123!');
  console.log('Admin login: admin@splitpro.demo / DemoPass123!');
  void admin;
  await disconnectDB();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
