import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { GroupMember } from '@/models/GroupMember';
import { Group } from '@/models/Group';
import { Expense } from '@/models/Expense';
import { PersonalExpense } from '@/models/PersonalExpense';
import { SettlementTransaction } from '@/models/SettlementTransaction';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    await connectDB();

    const myId = user._id.toString();
    const url = new URL(request.url);
    const scope = url.searchParams.get('scope') ?? 'all'; // 'all' | 'personal' | 'groups'
    const selectedGroupId = url.searchParams.get('groupId') || null;
    const range = url.searchParams.get('range') ?? 'all_time';

    const now = new Date();
    let startDate: Date | undefined;
    let endDate: Date | undefined;

    if (range === 'this_month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'last_month') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    } else if (range === 'this_year') {
      startDate = new Date(now.getFullYear(), 0, 1);
    }

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();
    const memberGroupIds = memberships.map((m) => m.groupId);

    const activeGroups = await Group.find({
      _id: { $in: memberGroupIds },
      archived: false,
    })
      .select('_id name isDirect defaultCurrency')
      .lean();

    const dateQuery =
      startDate || endDate
        ? {
            expenseDate: {
              ...(startDate ? { $gte: startDate } : {}),
              ...(endDate ? { $lte: endDate } : {}),
            },
          }
        : {};

    const targetGroupIds = selectedGroupId
      ? activeGroups.filter((g) => g._id.toString() === selectedGroupId).map((g) => g._id)
      : activeGroups.map((g) => g._id);

    const includeGroups = scope !== 'personal';
    const includePersonal = scope === 'all' || scope === 'personal';

    const [groupExpenses, personalEntries, settlements] = await Promise.all([
      includeGroups
        ? Expense.find({
            groupId: { $in: targetGroupIds },
            status: 'active',
            approvalStatus: { $ne: 'pending_acceptance' },
            ...dateQuery,
          })
            .select(
              '_id groupId totalAmountMinor currency categoryName expenseDate settlementStatus payerAllocations participantAllocations'
            )
            .populate('groupId', 'name isDirect')
            .lean()
        : Promise.resolve([]),
      includePersonal && !selectedGroupId
        ? PersonalExpense.find({ userId: user._id, ...dateQuery })
            .select('type amountMinor currency categoryName expenseDate')
            .lean()
        : Promise.resolve([]),
      includeGroups
        ? SettlementTransaction.find({
            $or: [{ payerId: user._id }, { recipientId: user._id }],
          })
            .select('status totalAmountMinor currency')
            .lean()
        : Promise.resolve([]),
    ]);

    const target = user.preferredCurrency;
    const byCategory = new Map<string, number>();
    const byMonth = new Map<
      string,
      { month: string; groupShareMinor: number; personalMinor: number; incomeMinor: number }
    >();
    const byGroup = new Map<
      string,
      {
        groupId: string;
        name: string;
        isDirect: boolean;
        totalGroupSpendMinor: number;
        myShareMinor: number;
        myPaidMinor: number;
        expenseCount: number;
      }
    >();

    let totalGroupBillMinor = 0;
    let myGroupShareMinor = 0;
    let myPaidInGroupsMinor = 0;
    let personalExpenseMinor = 0;
    let personalIncomeMinor = 0;
    let largestExpenseMinor = 0;
    let partiallySettledCount = 0;
    let fullySettledCount = 0;
    let unpaidCount = 0;

    for (const exp of groupExpenses) {
      const billConverted = convertMinorAmount(
        exp.totalAmountMinor,
        exp.currency,
        target
      ).convertedMinor;
      totalGroupBillMinor += billConverted;

      const myShareRaw = exp.participantAllocations
        .filter((p) => p.userId.toString() === myId)
        .reduce((s, p) => s + p.amountMinor, 0);
      const myShareConverted = convertMinorAmount(myShareRaw, exp.currency, target).convertedMinor;

      const myPaidRaw = exp.payerAllocations
        .filter((p) => p.userId.toString() === myId)
        .reduce((s, p) => s + p.amountMinor, 0);
      const myPaidConverted = convertMinorAmount(myPaidRaw, exp.currency, target).convertedMinor;

      myGroupShareMinor += myShareConverted;
      myPaidInGroupsMinor += myPaidConverted;

      if (myShareConverted > largestExpenseMinor) largestExpenseMinor = myShareConverted;
      if (exp.settlementStatus === 'partially_paid') partiallySettledCount += 1;
      else if (exp.settlementStatus === 'fully_paid') fullySettledCount += 1;
      else unpaidCount += 1;

      if (myShareConverted > 0) {
        byCategory.set(
          exp.categoryName,
          (byCategory.get(exp.categoryName) ?? 0) + myShareConverted
        );
      }

      const monthKey = new Date(exp.expenseDate).toISOString().slice(0, 7);
      const mEntry = byMonth.get(monthKey) ?? {
        month: monthKey,
        groupShareMinor: 0,
        personalMinor: 0,
        incomeMinor: 0,
      };
      mEntry.groupShareMinor += myShareConverted;
      byMonth.set(monthKey, mEntry);

      const gObj = exp.groupId as unknown as {
        _id: { toString(): string };
        name?: string;
        isDirect?: boolean;
      };
      const gid = gObj?._id?.toString() ?? 'unknown';
      const gEntry = byGroup.get(gid) ?? {
        groupId: gid,
        name: gObj?.isDirect ? `1-on-1 (${gObj.name})` : gObj?.name ?? 'Group',
        isDirect: Boolean(gObj?.isDirect),
        totalGroupSpendMinor: 0,
        myShareMinor: 0,
        myPaidMinor: 0,
        expenseCount: 0,
      };
      gEntry.totalGroupSpendMinor += billConverted;
      gEntry.myShareMinor += myShareConverted;
      gEntry.myPaidMinor += myPaidConverted;
      gEntry.expenseCount += 1;
      byGroup.set(gid, gEntry);
    }

    let personalExpenseCount = 0;
    for (const pe of personalEntries) {
      const converted = convertMinorAmount(pe.amountMinor, pe.currency, target).convertedMinor;
      const monthKey = new Date(pe.expenseDate).toISOString().slice(0, 7);
      const mEntry = byMonth.get(monthKey) ?? {
        month: monthKey,
        groupShareMinor: 0,
        personalMinor: 0,
        incomeMinor: 0,
      };

      if (pe.type === 'income') {
        personalIncomeMinor += converted;
        mEntry.incomeMinor += converted;
      } else {
        personalExpenseCount += 1;
        personalExpenseMinor += converted;
        if (converted > largestExpenseMinor) largestExpenseMinor = converted;
        byCategory.set(pe.categoryName, (byCategory.get(pe.categoryName) ?? 0) + converted);
        mEntry.personalMinor += converted;
      }
      byMonth.set(monthKey, mEntry);
    }

    const totalMySpendingMinor = myGroupShareMinor + personalExpenseMinor;
    const totalCount = groupExpenses.length + personalExpenseCount;

    const groupList = Array.from(byGroup.values())
      .map((g) => ({
        ...g,
        sharePercentage:
          myGroupShareMinor > 0
            ? Math.round((g.myShareMinor / myGroupShareMinor) * 100)
            : 0,
      }))
      .sort((a, b) => b.myShareMinor - a.myShareMinor);

    const categoryList = Array.from(byCategory.entries())
      .map(([category, amountMinor]) => ({ category, amountMinor }))
      .sort((a, b) => b.amountMinor - a.amountMinor);

    return ok({
      currency: target,
      availableGroups: activeGroups
        .filter((g) => !g.isDirect)
        .map((g) => ({ id: g._id.toString(), name: g.name })),
      metrics: {
        totalExpensesCount: totalCount,
        myTotalSpendingMinor: totalMySpendingMinor,
        myGroupShareMinor,
        myPaidInGroupsMinor,
        totalGroupBillMinor,
        personalExpenseMinor,
        personalIncomeMinor,
        netPersonalCashflowMinor: personalIncomeMinor - personalExpenseMinor,
        averageExpenseMinor: totalCount > 0 ? Math.round(totalMySpendingMinor / totalCount) : 0,
        largestExpenseMinor,
        partiallySettledCount,
        fullySettledCount,
        unpaidCount,
        totalSettlementsCount: settlements.length,
        topCategory: categoryList[0]?.category ?? null,
        topGroup: groupList[0]?.name ?? null,
      },
      spendingByCategory: categoryList,
      spendingByMonth: Array.from(byMonth.values()).sort((a, b) =>
        a.month.localeCompare(b.month)
      ),
      groupBreakdown: groupList,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
