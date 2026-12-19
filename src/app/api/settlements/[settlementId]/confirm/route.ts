import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { confirmSettlementTransaction } from '@/services/settlement.service';

export async function POST(
  _request: Request,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    const { user } = await requireUser();
    const { settlementId } = await context.params;
    const transaction = await confirmSettlementTransaction(settlementId, user._id.toString());
    return ok({ transaction });
  } catch (err) {
    return handleApiError(err);
  }
}
