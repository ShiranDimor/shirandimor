import { NextResponse } from 'next/server';
import { syncSubscribersBidirectional } from '@/lib/mondaySubscriberSync';
import { supabaseAdmin } from '@/lib/instantLogin';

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
  if ('error' in result) {
    return NextResponse.json(result, { status: 500 });
  }
  return NextResponse.json(result);
}
