import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { GroupMember } from '@/models/GroupMember';
import { Activity } from '@/models/Activity';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 25), 100);
    const page = Math.max(Number(url.searchParams.get('page') ?? 1), 1);

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();
    const groupIds = memberships.map((m) => m.groupId);

    const query = {
      $or: [{ actorId: user._id }, { groupId: { $in: groupIds } }],
    };

    const [items, total] = await Promise.all([
      Activity.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('actorId', 'name username avatar')
        .populate('groupId', 'name')
        .lean(),
      Activity.countDocuments(query),
    ]);

    return ok({ items, pagination: { page, limit, total } });
  } catch (err) {
    return handleApiError(err);
  }
}
