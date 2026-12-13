import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// בדיקת מדידה יומית (שירן 10.12.2026: "שיהיה לך מעקב על זה, לא להיות תלוי בי שאני אזכיר ואבדוק").
// בודק שכל מה שמודד את השיווק באמת עובד: ספירת מבקרים, אירועי משפך, דיווח הצטרפויות למטא (CAPI),
// קבלת התראות, סנכרון לידים ממטא. תקלה => משימה לקלוד (owner Claude, claude_status queued - העוזר
// הביצועי מטפל), לא לשירן. כל ריצה נרשמת ב-agent_runs כדי שבלוח רואים שהבדיקה רצה
const DAY = 864e5;

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const since24 = new Date(Date.now() - DAY).toISOString();
  const since7 = new Date(Date.now() - 7 * DAY).toISOString();
  const problems: { key: string; text: string }[] = [];
  const ok: string[] = [];

  // 1. מבקרים
  const [pv, fe] = await Promise.all([
    supabaseAdmin.from('page_views').select('id', { count: 'exact', head: true }).gte('created_at', since24),
    supabaseAdmin.from('funnel_events').select('id', { count: 'exact', head: true }).gte('created_at', since24),
  ]);
  if ((pv.count ?? 0) === 0 && (fe.count ?? 0) > 0) problems.push({ key: 'page_views', text: `ספירת המבקרים (page_views) לא רשמה אף כניסה ב-24 שעות, אבל נרשמו ${fe.count} אירועי משפך - כנראה PageViewTracker או /api/pv שבורים` });
  else ok.push(`מבקרים: ${pv.count ?? 0} צפיות ב-24 שעות`);

  // 2. Conversions API - מוגדר ועובד
  if (!process.env.META_CAPI_TOKEN) problems.push({ key: 'capi_token', text: 'META_CAPI_TOKEN לא מוגדר ב-Vercel - הצטרפויות לא מדווחות למטא מהשרת (רק מהפיקסל)' });
  else {
    // בדיקה אמיתית (11.12): שולחים אירוע בדיקה עם test_event_code - מופיע רק בלשונית "בדיקת
    // אירועים" במנהל האירועים, לא נספר בנתונים ולא משפיע על הקמפיין. events_received=1 = המפתח
    // באמת יכול לדווח הצטרפויות. (הבדיקה הקודמת קראה את פרטי הפיקסל, ו-"Missing Permission"
    // שם היה דו-משמעי)
    try {
      const crypto = await import('crypto');
      // ניסיון שני אחרי 20 שניות - ב-13.12 מטא החזירה 400 חד-פעמי, ובבדיקה חוזרת המפתח עבד
      const send = () => fetch(`https://graph.facebook.com/v21.0/${process.env.NEXT_PUBLIC_META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN || '')}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          test_event_code: 'TEST_HEALTH',
          data: [{
            event_name: 'PageView', event_time: Math.floor(Date.now() / 1000), action_source: 'website',
            event_source_url: 'https://www.shirandimor.com/', event_id: `health-${Date.now()}`,
            user_data: { em: [crypto.createHash('sha256').update('health-check@shirandimor.com').digest('hex')], client_user_agent: 'measurement-health' },
          }],
        }),
      });
      let r = await send();
      if (!r.ok) { await new Promise((res) => setTimeout(res, 20000)); r = await send(); }
      const j = await r.json().catch(() => null);
      if (r.ok && j?.events_received === 1) ok.push('מפתח CAPI עובד (אירוע בדיקה התקבל במטא)');
      else problems.push({ key: 'capi_token_invalid', text: `מטא דחתה אירוע בדיקה עם מפתח ה-CAPI (${j?.error?.code ?? r.status}: ${String(j?.error?.message || '').slice(0, 120)}) - הצטרפויות לא מדווחות למטא מהשרת. צריך מפתח חדש: מנהל האירועים → הפיקסל → הגדרות → Conversions API → יצירת אסימון גישה` });
    } catch { /* רשת - ננסה מחר */ }
    const { data: capi } = await supabaseAdmin.from('capi_log').select('ok, reason').gte('created_at', since7);
    const fails = (capi || []).filter((c) => !c.ok && c.reason !== 'no_identity');
    if (fails.length) problems.push({ key: 'capi_fail', text: `דיווח למטא (CAPI) נכשל ${fails.length} פעמים השבוע. אחרון: ${fails[fails.length - 1].reason}` });
    else ok.push(`CAPI: ${(capi || []).filter((c) => c.ok).length} דיווחים תקינים השבוע`);
  }

  // 3. קבלת התראות - שידורים ב-24 שעות שפחות מ-40% מהמכשירים אישרו
  const { data: logs } = await supabaseAdmin.from('notification_log').select('id, title, sent_count').gte('created_at', since24).lt('created_at', new Date(Date.now() - 3600e3).toISOString()).gte('sent_count', 10);
  for (const l of logs || []) {
    const { count } = await supabaseAdmin.from('notification_receipts').select('id', { count: 'exact', head: true }).eq('notification_log_id', l.id);
    const rate = (count ?? 0) / (l.sent_count || 1);
    if (rate < 0.4) problems.push({ key: `push_${l.id}`, text: `התראה "${l.title}" נשלחה ל-${l.sent_count} מכשירים ורק ${count ?? 0} אישרו קבלה (${Math.round(rate * 100)}%)` });
  }
  if (!(logs || []).length) ok.push('התראות: לא היו שידורים לבדוק');

  // 4. אירועי משפך בכלל זורמים (7 ימים)
  const { count: fe7 } = await supabaseAdmin.from('funnel_events').select('id', { count: 'exact', head: true }).gte('created_at', since7);
  if ((fe7 ?? 0) === 0) problems.push({ key: 'funnel', text: 'אף אירוע משפך (funnel_events) לא נרשם ב-7 ימים' });

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  for (const p of problems) {
    const ref = `measurement:${p.key}:${today}`;
    const { count } = await supabaseAdmin.from('tasks').select('id', { count: 'exact', head: true }).eq('source_ref', ref);
    if (count) continue;
    await supabaseAdmin.from('tasks').insert({
      title: `בדיקת מדידה: ${p.text.slice(0, 80)}`, description: `${p.text}\n\nלתקן ולבדוק פעמיים. לא להטריד את שירן אלא אם התיקון דורש אישור שלה (כסף/אתר/מיילים).`,
      owner_name: 'Claude', status: 'new', priority: 'high', source_ref: ref, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
    });
  }
  const summary = problems.length ? `נמצאו ${problems.length} תקלות מדידה - נפתחו משימות לתיקון: ${problems.map((p) => p.text).join(' · ').slice(0, 400)}` : `המדידה תקינה. ${ok.join(' · ')}`;
  await supabaseAdmin.from('agent_runs').insert({ agent_key: 'measurement', status: problems.length ? 'warn' : 'ok', summary, needs_shiran: false });
  return NextResponse.json({ ok: true, problems, fine: ok });
}
