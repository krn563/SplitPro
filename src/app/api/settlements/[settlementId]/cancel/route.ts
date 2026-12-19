import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { cancelSettlementTransaction } from '@/services/settlement.service';

export async function POST(
  request: Request,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { settlementId } = await context.params;
    let reason: string | undefined;
    try {
      const body = await request.json();
      reason = body?.reason;
    } catch {
      // Optional
    }
    const transaction = await cancelSettlementTransaction(
      settlementId,
      user._id.toString(),
      reason
    );
    return ok({ transaction });
  } catch (err) {
    return handleApiError(err);
  }
}
