import { connectDB } from '@/lib/db/connection';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Invitation } from '@/models/Invitation';

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();

    const invitations = await Invitation.find({
      status: 'pending',
      expiresAt: { $gt: new Date() },
      $or: [{ invitedUserId: user._id }, { invitedEmail: user.email.toLowerCase() }],
    })
      .sort({ createdAt: -1 })
      .populate('groupId', 'name category defaultCurrency description')
      .populate('invitedBy', 'name username')
      .lean();

    return ok({ invitations });
  } catch (err) {
    return handleApiError(err);
  }
}
