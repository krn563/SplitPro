import { handleApiError, ok } from '@/lib/api/response';
import { requireAdmin } from '@/lib/auth/middleware';
import { User } from '@/models/User';
import { Group } from '@/models/Group';
import { Expense } from '@/models/Expense';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { AuditLog } from '@/models/AuditLog';

export async function GET() {
  try {
    await requireAdmin();

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalGroups,
      totalExpenses,
      totalSettlements,
      users,
      recentAuditLogs,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ accountStatus: 'active' }),
      User.countDocuments({ accountStatus: 'suspended' }),
      Group.countDocuments({ archived: false }),
      Expense.countDocuments({ status: 'active' }),
      SettlementTransaction.countDocuments({}),
      User.find({}, 'name username email role accountStatus preferredCurrency createdAt')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      AuditLog.find({})
        .sort({ timestamp: -1 })
        .limit(50)
        .populate('actorId', 'name username email')
        .lean(),
    ]);

    return ok({
      stats: {
        totalUsers,
        activeUsers,
        suspendedUsers,
        totalGroups,
        totalExpenses,
        totalSettlements,
      },
      users,
      recentAuditLogs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
