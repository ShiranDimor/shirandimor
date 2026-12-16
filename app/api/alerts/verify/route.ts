import { NextResponse } from 'next/server';
import { verifyFreeEmailToken } from '@/lib/freeAlerts';

export const dynamic = 'force-dynamic';

// קישור אישי ממייל הפתיחה (16.12): /path/start?k=<token> פותח את כל המסלול גם במכשיר אחר
export async function GET(request: Request) {
  const k = new URL(request.url).searchParams.get('k') || '';
  const r = await verifyFreeEmailToken(k).catch(() => null);
  return NextResponse.json(r ? { ok: true, name: r.name } : { ok: false });
}
