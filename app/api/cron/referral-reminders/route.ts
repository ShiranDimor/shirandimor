import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUser } from '@/lib/webPush';

export const maxDuration = 60;

// תזכורת "חבר מביא חבר" למנויים (שירן, 1.12.2026: "כל כמה ימים, שלא יהיה מציק").
// רץ דרך pg_cron א'-ה' ב-18:30. כללים כדי שלא יציק:
// - רק מנוי/ה פעיל/ה שמצטרף/ת לפחות 14 יום (כבר ראה/תה ערך)
// - פעם ב-21 יום לכל היותר, ולא יותר מ-6 תזכורות בסך הכול
// - מי שהביא/ה חבר ב-30 הימים האחרונים - מדלגים (כבר משתף/ת)
// - עד 10 מנויים בריצה, כדי שזה יתפזר ולא יגיע לכולם באותו ערב
// רק התראת פוש באתר - בלי וואטסאפ ובלי מייל.
const MESSAGES = [
  { title: 'יש לך חבר שמדבר על מניות? 🎁', body: 'שלח/י לו את הלינק האישי שלך. אם הוא ממשיך אחרי החודש הראשון - את/ה מקבל/ת חודש חינם.' },
  { title: 'חודש חינם בשבילך', body: 'על כל חבר/ה שמצטרף/ת דרך הלינק שלך וממשיך/ה - חודש מנוי במתנה. הלינק מחכה לך בעמוד החשבון.' },
  { title: 'מכיר/ה מישהו שרוצה להתחיל נכון?', body: 'החודש הראשון שלו ב-₪1, ובשבילך חודש חינם כשהוא ממשיך. הלינק האישי שלך בעמוד החשבון.' },
];

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = Date.now();
  const iso = (d: number) => new Date(now - d * 24 * 3600_000).toISOString();

  const [{ data: members }, { data: recentRefs }] = await Promise.all([
    supabaseAdmin.from('profiles')
      .select('id, subscription_started_at, referral_reminded_at, referral_reminders_count, role, excluded_from_subscriber_list')
      .eq('subscription_status', 'active')
      .lte('subscription_started_at', iso(14))
      .lt('referral_reminders_count', 6)
      .or(`referral_reminded_at.is.null,referral_reminded_at.lte.${iso(21)}`)
      .order('referral_reminded_at', { ascending: true, nullsFirst: true })
      .limit(40),
    supabaseAdmin.from('referrals').select('referrer_user_id').not('referral_code', 'is', null).gte('created_at', iso(30)),
  ]);
  const activeReferrers = new Set((recentRefs || []).map((r) => r.referrer_user_id));
  const due = (members || []).filter((m) => m.role !== 'admin' && !m.excluded_from_subscriber_list && !activeReferrers.has(m.id)).slice(0, 10);

  let sent = 0;
  for (const m of due) {
    const msg = MESSAGES[(m.referral_reminders_count || 0) % MESSAGES.length];
    const res = await sendPushToUser(m.id, { title: msg.title, body: msg.body, url: '/account#referral' }).catch(() => null);
    // מסמנים גם אם אין מכשיר - שלא ננסה כל ערב מחדש
    await supabaseAdmin.from('profiles').update({ referral_reminded_at: new Date().toISOString(), referral_reminders_count: (m.referral_reminders_count || 0) + 1 }).eq('id', m.id);
    if (res && res.sent > 0) sent++;
  }

  await supabaseAdmin.from('agent_runs').insert({
    agent_key: 'referral_reminders', status: 'ok',
    summary: due.length ? `תזכורת חבר מביא חבר נשלחה ל-${sent} מנויים (${due.length} נבדקו)` : 'אין היום מנויים שמגיעה להם תזכורת',
  }).then(() => {}, () => {});

  return NextResponse.json({ ok: true, checked: due.length, sent });
}
