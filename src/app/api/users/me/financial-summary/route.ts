import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { convertMinorAmount } from '@/lib/currency';
import { GroupMember } from '@/models/GroupMember';
import { Group } from '@/models/Group';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { PersonalExpense } from '@/models/PersonalExpense';
import { User } from '@/models/User';
import {
  computeExpensePairwiseDebts,
  computeGroupNetBalances,
} from '@/services/balance.service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const userId = user._id.toString();
    const url = new URL(request.url);
    const range = url.searchParams.get('range') ?? 'this_month';

    const now = new Date();
    let startDate: Date | undefined;
    let endDate: Date | undefined;

    if (range === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (range === 'this_week') {
      const day = now.getDay();
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
    } else if (range === 'this_month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'last_month') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    } else if (range === 'this_year') {
      startDate = new Date(now.getFullYear(), 0, 1);
    } else if (range === 'custom') {
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      if (from) startDate = new Date(from);
      if (to) endDate = new Date(to);
    }

    const dateFilter: Record<string, unknown> = {};
    if (startDate || endDate) {
      dateFilter.expenseDate = {
        ...(startDate ? { $gte: startDate } : {}),
        ...(endDate ? { $lte: endDate } : {}),
      };
    }

    const [memberships, pendingSettlementsCount, personalExpenses] = await Promise.all([
      GroupMember.find({
        userId: user._id,
        status: 'active',
      })
        .select('groupId')
        .lean(),
      SettlementTransaction.countDocuments({
        $or: [{ payerId: user._id }, { recipientId: user._id }],
        status: 'pending',
      }),
      PersonalExpense.find({
        userId: user._id,
        type: 'expense',
        ...dateFilter,
      })
        .select('amountMinor currency expenseDate')
        .lean(),
    ]);
    const groupIds = memberships.map((m) => m.groupId);

    const groups = await Group.find({
      _id: { $in: groupIds },
      archived: false,
    })
      .select('name category isDirect defaultCurrency')
      .lean();

    const activeGroupIds = groups.map((g) => g._id);
    const [allGroupExpenses, allAllocations, memberCounts] = await Promise.all([
      Expense.find({
        groupId: { $in: activeGroupIds },
        status: 'active',
      })
        .select(
          '_id title groupId totalAmountMinor currency groupCurrencyAmountMinor expenseDate payerAllocations participantAllocations settlementStatus'
        )
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: activeGroupIds },
        status: 'confirmed',
      })
        .select('expenseId groupId payerId recipientId amountMinor status')
        .lean(),
      GroupMember.aggregate([
        { $match: { groupId: { $in: activeGroupIds }, status: 'active' } },
        { $group: { _id: '$groupId', count: { $sum: 1 } } },
      ]),
    ]);

    const memberCountMap = new Map<string, number>(
      memberCounts.map((c: { _id: { toString(): string }; count: number }) => [
        c._id.toString(),
        c.count,
      ])
    );

    const targetCurrency = user.preferredCurrency;
    let totalYouOweMinor = 0;
    let totalOwedToYouMinor = 0;
    let totalGroupExpensesMinor = 0;
    let partiallySettledCount = 0;

    interface BreakdownRow {
      expenseId: string;
      expenseTitle: string;
      groupId: string;
      groupName: string;
      isDirect: boolean;
      counterpartyId: string;
      amountMinor: number;
      currency: string;
      preferredAmountMinor: number;
    }

    const youOweRows: BreakdownRow[] = [];
    const owedToYouRows: BreakdownRow[] = [];
    const counterpartyIds = new Set<string>();

    const groupSummaries = groups.map((g) => {
      const gid = g._id.toString();
      const gExpenses = allGroupExpenses.filter((e) => e.groupId.toString() === gid);
      const gAllocations = allAllocations.filter((a) => a.groupId.toString() === gid);

      const netMap = computeGroupNetBalances(gExpenses, gAllocations, g.defaultCurrency);
      const userNetGroupMinor = netMap.get(userId) ?? 0;

      for (const exp of gExpenses) {
        const debts = computeExpensePairwiseDebts(exp, gAllocations);
        for (const d of debts) {
          if (d.remainingMinor <= 0) continue;
          if (d.debtorId === userId) {
            const pref = convertMinorAmount(d.remainingMinor, exp.currency, targetCurrency).convertedMinor;
            totalYouOweMinor += pref;
            counterpartyIds.add(d.creditorId);
            youOweRows.push({
              expenseId: d.expenseId,
              expenseTitle: d.title,
              groupId: gid,
              groupName: g.name,
              isDirect: Boolean(g.isDirect),
              counterpartyId: d.creditorId,
              amountMinor: d.remainingMinor,
              currency: exp.currency,
              preferredAmountMinor: pref,
            });
          } else if (d.creditorId === userId) {
            const pref = convertMinorAmount(d.remainingMinor, exp.currency, targetCurrency).convertedMinor;
            totalOwedToYouMinor += pref;
            counterpartyIds.add(d.debtorId);
            owedToYouRows.push({
              expenseId: d.expenseId,
              expenseTitle: d.title,
              groupId: gid,
              groupName: g.name,
              isDirect: Boolean(g.isDirect),
              counterpartyId: d.debtorId,
              amountMinor: d.remainingMinor,
              currency: exp.currency,
              preferredAmountMinor: pref,
            });
          }
        }
      }

      let groupSpendMinor = 0;
      for (const exp of gExpenses) {
        if (exp.settlementStatus === 'partially_paid') {
          partiallySettledCount += 1;
        }
        const inRange =
          (!startDate || new Date(exp.expenseDate) >= startDate) &&
          (!endDate || new Date(exp.expenseDate) <= endDate);
        if (inRange) {
          const { convertedMinor } = convertMinorAmount(
            exp.totalAmountMinor,
            exp.currency,
            g.defaultCurrency,
            exp.exchangeRateUsed
          );
          groupSpendMinor += convertedMinor;

          const myPart = exp.participantAllocations.find(
            (p) => p.userId.toString() === userId
          );
          if (myPart && myPart.amountMinor > 0) {
            const { convertedMinor: prefSpend } = convertMinorAmount(
              myPart.amountMinor,
              exp.currency,
              targetCurrency
            );
            totalGroupExpensesMinor += prefSpend;
          }
        }
      }

      const memberCount = memberCountMap.get(gid) ?? 1;

      return {
        id: gid,
        name: g.name,
        category: g.category,
        isDirect: Boolean(g.isDirect),
        defaultCurrency: g.defaultCurrency,
        totalSpendingMinor: groupSpendMinor,
        userBalanceMinor: userNetGroupMinor,
        memberCount,
      };
    });

    const regularGroupSummaries = groupSummaries.filter((g) => !g.isDirect);

    let personalSpendingMinor = 0;
    for (const pe of personalExpenses) {
      const { convertedMinor } = convertMinorAmount(
        pe.amountMinor,
        pe.currency,
        targetCurrency
      );
      personalSpendingMinor += convertedMinor;
    }

    const counterparties = await User.find({ _id: { $in: Array.from(counterpartyIds) } })
      .select('name username')
      .lean();
    const userNameMap = new Map(
      counterparties.map((u) => [u._id.toString(), u.name])
    );

    const attachNames = (rows: BreakdownRow[]) =>
      rows.map((r) => ({
        ...r,
        counterpartyName: userNameMap.get(r.counterpartyId) ?? 'Member',
      }));

    return ok({
      currency: targetCurrency,
      summary: {
        totalYouOweMinor,
        totalOwedToYouMinor,
        netBalanceMinor: totalOwedToYouMinor - totalYouOweMinor,
        totalGroupExpensesMinor,
        personalSpendingMinor,
        pendingSettlementsCount,
        activeGroupsCount: regularGroupSummaries.length,
        partiallySettledExpensesCount: partiallySettledCount,
      },
      youOweBreakdown: attachNames(youOweRows),
      owedToYouBreakdown: attachNames(owedToYouRows),
      groups: regularGroupSummaries,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
