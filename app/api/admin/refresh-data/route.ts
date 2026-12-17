import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { syncSubscribersBidirectional } from '@/lib/mondaySubscriberSync';
import { refreshRetentionStatus } from '@/lib/retentionAgent';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// כפתור "לרענן נתונים" באדמין (שירן 6.12): מריץ עכשיו את מה שבדרך כלל מתעדכן רק בבדיקה המתוזמנת -
// סנכרון המנויים מול מאנדיי (רק אם עוד לא רץ היום - ר' למטה) ומצב השימור של כל מנוי - ואז העמוד נטען מחדש.
// שאר הנתונים באדמין (מספרים, לידים, משימות) כבר נקראים ישירות מהמסד בכל טעינה.
// הבדיקות המתוזמנות ממשיכות לרוץ כרגיל - זה בנוסף, לא במקום.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const done: string[] = [];
  const failed: string[] = [];

  // מכסת מאנדיי (שירן 16.12): המכסה היומית של מאנדיי נגמרה סביב 16:30, והכפתור הזה הריץ סנכרון מלא
  // בכל לחיצה (7 פעמים בשבוע מעבר לריצה היומית). לכן הסנכרון מול מאנדיי רץ פעם אחת ביום: אם כבר
  // הייתה היום (שעון ישראל) ריצה מוצלחת - מדלגים עליה כאן ומרעננים רק את מצב השימור.
  // סנכרון מיידי בכל זאת: כפתור "סנכרון מלא" בעמוד המנויים (app/api/sync-subscribers).
  const todayIL = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const { data: lastSync } = await supabaseAdmin
    .from('agent_runs')
    .select('ran_at')
    .eq('agent_key', 'monday_sync')
    .in('status', ['ok', 'warn'])
    .order('ran_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const syncedToday = !!lastSync?.ran_at
    && new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(lastSync.ran_at)) === todayIL;

  const monday = syncedToday
    ? null
    : await syncSubscribersBidirectional().catch((e) => ({ error: e instanceof Error ? e.message : 'שגיאה' }));
  if (monday === null) done.push('מנויים מול מאנדיי - כבר סונכרנו היום');
  else if ('error' in monday) failed.push('הסנכרון מול מאנדיי');
  else {
    const parts = [`נבדקו ${monday.checked}`];
    if (monday.created) parts.push(`נוספו באתר: ${monday.createdNames.join(', ')}`);
    if (monday.removed) parts.push(`הוסרה גישה: ${monday.removedNames.join(', ')}`);
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'monday_sync', status: 'ok', summary: `רענון ידני מהאדמין · ${parts.join(' · ')}`.slice(0, 600), needs_shiran: false });
    done.push('מנויים מול מאנדיי');
  }

  const ret = await refreshRetentionStatus().catch(() => null);
  if (ret) done.push('מצב השימור של כל מנוי');
  else failed.push('מצב השימור');

  return NextResponse.json({ ok: failed.length === 0, done, failed });
}
