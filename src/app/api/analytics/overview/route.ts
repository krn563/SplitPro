import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { PersonalExpense } from '@/models/PersonalExpense';
import { SettlementTransaction } from '@/models/SettlementTransaction';

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();
    const groupIds = memberships.map((m) => m.groupId);

    const [groupExpenses, personalExpenses, settlements] = await Promise.all([
      Expense.find({ groupId: { $in: groupIds }, status: 'active' })
        .populate('groupId', 'name')
        .lean(),
      PersonalExpense.find({ userId: user._id, type: 'expense' }).lean(),
      SettlementTransaction.find({
        $or: [{ payerId: user._id }, { recipientId: user._id }],
      }).lean(),
    ]);

    const target = user.preferredCurrency;
    const byCategory = new Map<string, number>();
    const byMonth = new Map<string, { month: string; groupMinor: number; personalMinor: number }>();
    const byGroup = new Map<string, { name: string; amountMinor: number }>();

    let totalGroupMinor = 0;
    let totalPersonalMinor = 0;
    let largestMinor = 0;
    let partiallySettledCount = 0;
    let fullySettledCount = 0;

    for (const exp of groupExpenses) {
      const { convertedMinor } = convertMinorAmount(exp.totalAmountMinor, exp.currency, target);
      totalGroupMinor += convertedMinor;
      if (convertedMinor > largestMinor) largestMinor = convertedMinor;
      if (exp.settlementStatus === 'partially_paid') partiallySettledCount += 1;
      if (exp.settlementStatus === 'fully_paid') fullySettledCount += 1;

      byCategory.set(exp.categoryName, (byCategory.get(exp.categoryName) ?? 0) + convertedMinor);

      const monthKey = new Date(exp.expenseDate).toISOString().slice(0, 7);
      const mEntry = byMonth.get(monthKey) ?? { month: monthKey, groupMinor: 0, personalMinor: 0 };
      mEntry.groupMinor += convertedMinor;
      byMonth.set(monthKey, mEntry);

      const gObj = exp.groupId as unknown as { _id: { toString(): string }; name?: string };
      const gid = gObj?._id?.toString() ?? 'unknown';
      const gEntry = byGroup.get(gid) ?? { name: gObj?.name ?? 'Group', amountMinor: 0 };
      gEntry.amountMinor += convertedMinor;
      byGroup.set(gid, gEntry);
    }

    for (const pe of personalExpenses) {
      const { convertedMinor } = convertMinorAmount(pe.amountMinor, pe.currency, target);
      totalPersonalMinor += convertedMinor;
      if (convertedMinor > largestMinor) largestMinor = convertedMinor;

      byCategory.set(pe.categoryName, (byCategory.get(pe.categoryName) ?? 0) + convertedMinor);

      const monthKey = new Date(pe.expenseDate).toISOString().slice(0, 7);
      const mEntry = byMonth.get(monthKey) ?? { month: monthKey, groupMinor: 0, personalMinor: 0 };
      mEntry.personalMinor += convertedMinor;
      byMonth.set(monthKey, mEntry);
    }

    const totalCount = groupExpenses.length + personalExpenses.length;
    const totalSpendingMinor = totalGroupMinor + totalPersonalMinor;

    return ok({
      currency: target,
      metrics: {
        totalExpensesCount: totalCount,
        totalSpendingMinor,
        groupSpendingMinor: totalGroupMinor,
        personalSpendingMinor: totalPersonalMinor,
        averageExpenseMinor: totalCount > 0 ? Math.round(totalSpendingMinor / totalCount) : 0,
        largestExpenseMinor: largestMinor,
        partiallySettledCount,
        fullySettledCount,
        totalSettlementsCount: settlements.length,
      },
      spendingByCategory: Array.from(byCategory.entries())
        .map(([category, amountMinor]) => ({ category, amountMinor }))
        .sort((a, b) => b.amountMinor - a.amountMinor),
      spendingByMonth: Array.from(byMonth.values()).sort((a, b) =>
        a.month.localeCompare(b.month)
      ),
      spendingByGroup: Array.from(byGroup.values()).sort(
        (a, b) => b.amountMinor - a.amountMinor
      ),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
