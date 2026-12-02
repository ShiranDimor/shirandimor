import { NextResponse } from 'next/server';
import { isQuietNow } from '@/lib/quietHours';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUser } from '@/lib/webPush';

export const maxDuration = 60;

// תזכורת "חבר מביא חבר" לכל המנויים הפעילים, יחד, פעם בשבוע - יום חמישי 20:15 (שירן, 1.12.2026).
// pg_cron מפעיל ב-17:15 וב-18:15 UTC בחמישי (כדי לכסות שעון חורף וקיץ), והקוד שולח רק כשבישראל
// השעה 20, ורק אם לא נשלחה תזכורת ב-6 הימים האחרונים. פוש באתר בלבד - בלי וואטסאפ ובלי מייל.
const MESSAGES = [
  { title: 'יש לך חבר שמדבר על מניות? 🎁', body: 'שלח/י לו את הלינק האישי שלך. אם הוא ממשיך אחרי החודש הראשון - את/ה מקבל/ת חודש חינם.' },
  { title: 'חודש חינם בשבילך', body: 'על כל חבר/ה שמצטרף/ת דרך הלינק שלך וממשיך/ה - חודש מנוי במתנה. הלינק מחכה לך בעמוד החשבון.' },
  { title: 'מכיר/ה מישהו שרוצה להתחיל נכון?', body: 'החודש הראשון שלו ב-₪1, ובשבילך חודש חינם כשהוא ממשיך. הלינק האישי שלך בעמוד החשבון.' },
];

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // שעות שקטות (22:00-08:00, שבת) - לא שולחים, הריצה הבאה בחלון תתפוס (ר' lib/quietHours.ts)
  if (isQuietNow()) return NextResponse.json({ ok: true, skipped: 'quiet_hours' });
  const ilHour = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', hour: 'numeric', hour12: false }));
  const force = new URL(request.url).searchParams.get('force') === '1';
  if (ilHour !== 20 && !force) return NextResponse.json({ ok: true, skipped: 'not_20_israel' });

  const sixDaysAgo = new Date(Date.now() - 6 * 24 * 3600_000).toISOString();
  const { data: members } = await supabaseAdmin.from('profiles')
    .select('id, referral_reminders_count, role, excluded_from_subscriber_list')
    .eq('subscription_status', 'active')
    .or(`referral_reminded_at.is.null,referral_reminded_at.lte.${sixDaysAgo}`);
  const due = (members || []).filter((m) => m.role !== 'admin' && !m.excluded_from_subscriber_list);

  // אותו נוסח לכולם השבוע (מתחלף משבוע לשבוע)
  const week = Math.floor(Date.now() / (7 * 24 * 3600_000));
  const msg = MESSAGES[week % MESSAGES.length];
  let sent = 0;
  await Promise.all(due.map(async (m) => {
    const res = await sendPushToUser(m.id, { title: msg.title, body: msg.body, url: '/account#referral' }).catch(() => null);
    if (res && res.sent > 0) sent++;
  }));
  if (due.length) {
    await supabaseAdmin.from('profiles').update({ referral_reminded_at: new Date().toISOString() }).in('id', due.map((m) => m.id));
  }

  await supabaseAdmin.from('agent_runs').insert({
    agent_key: 'referral_reminders', status: 'ok',
    summary: due.length ? `תזכורת חבר מביא חבר נשלחה: הגיעה ל-${sent} מתוך ${due.length} מנויים (השאר בלי התראות פעילות)` : 'כולם כבר קיבלו תזכורת השבוע',
  }).then(() => {}, () => {});

  return NextResponse.json({ ok: true, checked: due.length, sent });
}
