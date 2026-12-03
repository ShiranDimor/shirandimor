import { NextResponse } from 'next/server';
import { runRetentionAgent } from '@/lib/retentionAgent';

export const maxDuration = 60;

// סוכן השימור - פעם ביום (pg_cron). ר' lib/retentionAgent.ts
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const dryRun = new URL(request.url).searchParams.get('dry') === '1';
  try {
    return NextResponse.json(await runRetentionAgent({ dryRun }));
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'שגיאה';
    const { supabaseAdmin } = await import('@/lib/instantLogin');
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'retention', status: 'error', summary: `סוכן השימור נכשל: ${msg}`, needs_shiran: false });
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
