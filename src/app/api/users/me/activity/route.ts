import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { GroupMember } from '@/models/GroupMember';
import { Group } from '@/models/Group';
import { Activity } from '@/models/Activity';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 25), 100);
    const page = Math.max(Number(url.searchParams.get('page') ?? 1), 1);

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    })
      .select('groupId')
      .lean();
    const memberGroupIds = memberships.map((m) => m.groupId);

    const activeGroups = await Group.find({
      _id: { $in: memberGroupIds },
      archived: false,
    })
      .select('_id')
      .lean();
    const activeGroupIds = activeGroups.map((g) => g._id);

    const query = {
      $or: [
        { actorId: user._id, groupId: { $in: activeGroupIds } },
        { actorId: user._id, groupId: { $exists: false } },
        { groupId: { $in: activeGroupIds } },
      ],
    };

    const [items, total] = await Promise.all([
      Activity.find(query)
        .select('summary action createdAt actorId groupId')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('actorId', 'name username avatar')
        .populate('groupId', 'name isDirect')
        .lean(),
      page === 1 && limit <= 25 ? Promise.resolve(0) : Activity.countDocuments(query),
    ]);

    return ok({ items, pagination: { page, limit, total } });
  } catch (err) {
    return handleApiError(err);
  }
}
