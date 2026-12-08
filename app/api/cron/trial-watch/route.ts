import { NextResponse } from 'next/server';
import { listTrialWatch, storeTrialWatch } from '@/lib/trialWatch';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// כל שעה (pg_cron, PG_CRON_SECRET): מחשב מחדש את "החודש הראשון ב-₪1" ושומר ב-trial_watch - כדי שהפוש של 07:58 וה"מחכים לך" יספרו נכון
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const rows = await listTrialWatch();
    await storeTrialWatch(rows);
    return NextResponse.json({ ok: true, members: rows.length, needsShiran: rows.filter((r) => r.needsShiran).length });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'שגיאה' }, { status: 500 });
  }
}
