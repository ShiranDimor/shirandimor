import { NextResponse } from 'next/server';
import { runEmailCampaignsDaily } from '@/lib/emailSeries';

export const maxDuration = 300;

// סוכן קמפייני המייל - כל בוקר 10:07 (pg_cron). ר' lib/emailSeries.ts
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await runEmailCampaignsDaily()) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
