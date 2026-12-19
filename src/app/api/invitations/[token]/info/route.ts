import { connectDB } from '@/lib/db/connection';
import { handleApiError, notFound, ok } from '@/lib/api/response';
import { hashToken } from '@/lib/auth/session';
import { Invitation } from '@/models/Invitation';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    await connectDB();

    const invitation = await Invitation.findOne({
      tokenHash: hashToken(token),
      status: 'pending',
      expiresAt: { $gt: new Date() },
    })
      .populate('groupId', 'name category description defaultCurrency')
      .populate('invitedBy', 'name username')
      .lean();

    if (!invitation || !invitation.groupId) {
      return notFound('This invite link is invalid or has expired');
    }

    return ok({
      invitation: {
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        invitedEmail: invitation.invitedEmail,
        group: invitation.groupId,
        invitedBy: invitation.invitedBy,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
