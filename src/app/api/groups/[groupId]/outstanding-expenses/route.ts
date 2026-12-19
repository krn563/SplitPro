import { handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import {
  getDailyConsolidationSuggestions,
  getGroupOutstandingDebts,
} from '@/services/settlement.service';

export async function GET(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { groupId } = await context.params;
    await requireGroupMembership(groupId, user._id.toString());

    const url = new URL(request.url);
    const debtorId = url.searchParams.get('debtorId') ?? user._id.toString();
    const creditorId = url.searchParams.get('creditorId') ?? undefined;

    const [outstandingDebts, dailySuggestions] = await Promise.all([
      getGroupOutstandingDebts(groupId, debtorId, creditorId),
      getDailyConsolidationSuggestions(groupId, debtorId),
    ]);

    return ok({
      outstandingDebts,
      dailySuggestions,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
