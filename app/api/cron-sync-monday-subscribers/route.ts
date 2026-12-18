import { NextResponse } from 'next/server';
import { syncSubscribersBidirectional } from '@/lib/mondaySubscriberSync';
import { supabaseAdmin } from '@/lib/instantLogin';
import { syncFunnelStages } from '@/lib/mondayFunnelStage';
import { snapshotMondayUsage } from '@/lib/mondayUsage';

// GET - מופעל ע"י Vercel Cron פעם ביום, סנכרון דו-כיווני מלא מול קבוצת הסוחרים במאנדיי:
// גם מי שקיים רק במאנדיי (למשל שולב ידנית, או מעולם לא נכנס לאתר בעצמו) נספר אוטומטית כמנוי/ה
// פעיל/ה באתר, וגם מי שכבר לא בקבוצה במאנדיי מאבד/ת גישה פעילה באתר אוטומטית תוך 24 שעות -
// בלי שצריך לזכור ללחוץ על "סנכרון מלא" הידני בפאנל הניהול בכל פעם שמישהו מוסר/ת מהקבוצה
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const authHeader = request.headers.get('authorization');
  const providedToken = authHeader?.replace('Bearer ', '') || searchParams.get('token');

  if (providedToken !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // 19.12: נתוני השימוש של אתמול במאנדיי (מי שורף את המכסה) - נשמרים ב-admin_kv, ר' lib/mondayUsage.ts
  await snapshotMondayUsage().catch(() => null);
  const result = await syncSubscribersBidirectional();
  // דיווח ללוח הבקרה ("הצוות שלך") - כדי שיהיה רואים שהסנכרון מול מאנדיי רץ ומה הוא שינה
  try {
    if ('error' in result) {
      await supabaseAdmin.from('agent_runs').insert({ agent_key: 'monday_sync', status: 'error', summary: `הסנכרון נכשל: ${String(result.error).slice(0, 200)}`, needs_shiran: true });
    } else {
      const parts = [`נבדקו ${result.checked}`];
      if (result.created) parts.push(`נוספו באתר: ${result.createdNames.join(', ')}`);
      if (result.removed) parts.push(`הוסרה גישה: ${result.removedNames.join(', ')}`);
      if (result.unverifiedNoPhone?.length) parts.push(`בלי טלפון במאנדיי: ${result.unverifiedNoPhone.join(', ')}`);
      await supabaseAdmin.from('agent_runs').insert({
        agent_key: 'monday_sync',
        status: result.unverifiedNoPhone?.length ? 'warn' : 'ok',
        summary: parts.join(' · ').slice(0, 600),
        needs_shiran: !!result.unverifiedNoPhone?.length,
      });
    }
  } catch { /* הדיווח לא אמור להפיל את הסנכרון */ }
  // 18.12 (תוכנית 30 יום): "שלב במשפך" במאנדיי מתעדכן לבד אחרי הסנכרון
  let stages: Awaited<ReturnType<typeof syncFunnelStages>> | { error: string };
  try {
    stages = await syncFunnelStages();
    const c = stages.counts;
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'monday_sync', status: 'ok', needs_shiran: false,
      summary: `שלבי המשפך במאנדיי עודכנו (${stages.changed} כרטיסים): ` + Object.entries(c).filter(([k]) => /^\d/.test(k)).map(([k, v]) => `${k.replace(/^\d\. /, '')} ${v}`).join(' · ') });
  } catch (e) {
    stages = { error: String(e) };
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'monday_sync', status: 'warn', needs_shiran: false, summary: `עדכון שלבי המשפך נכשל: ${String(e).slice(0, 200)}` }).then(() => {}, () => {});
  }
  if ('error' in result) {
    return NextResponse.json({ ...result, stages }, { status: 500 });
  }
  return NextResponse.json({ ...result, stages });
}
