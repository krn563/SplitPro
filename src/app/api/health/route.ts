import mongoose from 'mongoose';
import { connectDB } from '@/lib/db/connection';
import { ok } from '@/lib/api/response';

export const dynamic = 'force-dynamic';

export async function GET() {
  let dbStatus = 'disconnected';
  try {
    await connectDB();
    dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'connecting';
  } catch {
    dbStatus = 'unconfigured_or_error';
  }

  return ok({
    service: 'SplitPro',
    status: 'ok',
    database: dbStatus,
    timestamp: new Date().toISOString(),
  });
}
