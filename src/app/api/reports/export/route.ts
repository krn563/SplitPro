import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db/connection';
import { handleApiError } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { toMajorUnits } from '@/lib/currency';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { PersonalExpense } from '@/models/PersonalExpense';

function csvEscape(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    await connectDB();

    const url = new URL(request.url);
    const scope = url.searchParams.get('scope') ?? 'all';

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();
    const groupIds = memberships.map((m) => m.groupId);

    const rows: string[] = [
      'Type,Date,Title,Category,Amount,Currency,Group,SettlementStatus',
    ];

    if (scope === 'all' || scope === 'group') {
      const groupExpenses = await Expense.find({
        groupId: { $in: groupIds },
        status: 'active',
      })
        .sort({ expenseDate: -1 })
        .populate('groupId', 'name')
        .lean();

      for (const e of groupExpenses) {
        const gName = (e.groupId as unknown as { name?: string })?.name ?? 'Group';
        rows.push(
          [
            'Group',
            new Date(e.expenseDate).toISOString().slice(0, 10),
            csvEscape(e.title),
            csvEscape(e.categoryName),
            toMajorUnits(e.totalAmountMinor, e.currency),
            e.currency,
            csvEscape(gName),
            e.settlementStatus,
          ].join(',')
        );
      }
    }

    if (scope === 'all' || scope === 'personal') {
      const personal = await PersonalExpense.find({ userId: user._id })
        .sort({ expenseDate: -1 })
        .lean();

      for (const p of personal) {
        rows.push(
          [
            p.type === 'income' ? 'Personal Income' : 'Personal Expense',
            new Date(p.expenseDate).toISOString().slice(0, 10),
            csvEscape(p.title),
            csvEscape(p.categoryName),
            toMajorUnits(p.amountMinor, p.currency),
            p.currency,
            'Personal',
            'N/A',
          ].join(',')
        );
      }
    }

    return new NextResponse(rows.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="splitpro-report.csv"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
