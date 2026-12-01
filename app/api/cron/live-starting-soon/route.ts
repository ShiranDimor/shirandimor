import { NextResponse } from 'next/server';
import { runLiveStartingSoonReminder } from '@/lib/automations';

// רץ כל 5 דקות דרך pg_cron ב-Supabase (live-starting-soon-5min) - יוצא כ-30 דקות לפני כל לייב.
// בעבר: cron יומי של Vercel ב-16:00, שבפועל רץ מתישהו בתוך השעה (1.12: 16:17 ללייב של 16:30)
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}` && authHeader !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runLiveStartingSoonReminder();
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error('אוטומציה: תזכורת לייב מתחיל בקרוב - נכשלה', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'שגיאה' }, { status: 500 });
  }
}
