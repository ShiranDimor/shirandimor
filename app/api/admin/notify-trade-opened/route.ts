import { sendPushToAdmins } from '@/lib/webPush';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToActiveSubscribers, sendPushToNonSubscribers } from '@/lib/webPush';
import { freeEmailTradeOpened, offerLine } from '@/lib/freeAlerts';

async function requireAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');

  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;

  const { data: adminProfile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (adminProfile?.role !== 'admin') return null;

  return user;
}

// POST - שולח התראת פוש שעסקה חדשה נפתחה בתיק. למנויים - עם כל הפרטים (סימבול, כיוון, כניסה,
// סטופ). למי שאינו מנוי - גרסה מטושטשת בלי הסימבול, כדי לשמור את הערך שהמנוי משלם עליו, אבל
// עדיין לתת תחושה של "קורה משהו עכשיו" כדי לעודד הצטרפות. נקרא מה-client מיד אחרי שהעסקה
// נוספה בהצלחה דרך supabase ישירות (לא דרך ה-route הזה) - זה רק אחראי על ההתראה עצמה
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const { symbol, direction, entryPrice, stopLoss, halfSize } = body as {
    symbol?: string;
    direction?: string;
    entryPrice?: number;
    stopLoss?: number;
    halfSize?: boolean;
  };
  if (!symbol) return NextResponse.json({ error: 'חסר סימבול' }, { status: 400 });

  const dirLabel = direction === 'short' ? 'שורט' : 'לונג';

  // חצי כמות מופיע בכותרת עצמה (לא רק בגוף ההודעה) - הכותרת תמיד מודגשת ולא נחתכת כמו גוף
  // ארוך, ושירן ביקשה מפורשות שזה לא יפספס כי זה משנה את הסיכון בפועל של המנוי שמעתיק את העסקה
  await sendPushToActiveSubscribers({
    title: halfSize ? `🆕 עסקה חדשה (חצי כמות ⚠️) - ${symbol}` : `🆕 עסקה חדשה בתיק - ${symbol}`,
    body: `${dirLabel}${entryPrice ? ` · כניסה: $${entryPrice}` : ''}${stopLoss ? ` · סטופ: $${stopLoss}` : ''} · ⚠️ לא ייעוץ/המלצה`,
    url: '/portfolio?trade=new',
  }, 'trade');

  // 16.12: כמה עסקאות שנפתחות יחד (למשל SITM ו-ARM באותה דקה) - ההתראה הכללית (בלי שם המניה) ללא-מנויים,
  // המייל החינמי והתזכורת לשירן לפרסם בערוץ יוצאים פעם אחת בלבד, לא פעם לכל עסקה. המנויים כן מקבלים כל עסקה
  const GENERIC_KEY = 'trade-opened-generic-at';
  const { data: lastGeneric } = await supabaseAdmin.from('admin_kv').select('value').eq('key', GENERIC_KEY).maybeSingle();
  if (lastGeneric?.value && Date.now() - new Date(lastGeneric.value).getTime() < 10 * 60_000) {
    return NextResponse.json({ ok: true, freeEmails: 0, genericSkipped: true });
  }
  await supabaseAdmin.from('admin_kv').upsert({ key: GENERIC_KEY, value: new Date().toISOString(), updated_at: new Date().toISOString() });

  await sendPushToNonSubscribers({
    // 16.12 (שירן): ההתראה החינמית היא הרגע שבו מבינים מה חסר - איזו מניה. ההזמנה ל-₪1 כאן
    title: '🆕 נכנסתי עכשיו לעסקה חדשה',
    body: `איזו מניה, הכניסה והסטופ - אצל המנויים, עכשיו. ${offerLine()} ←`,
    url: '/portfolio?trade=new',
  }, 'trade');

  // עדכונים חינמיים במייל (14.12) - שנפתחה עסקה, בלי הסימבול
  const freeEmails = await freeEmailTradeOpened({ symbol, direction }).catch(() => 0);
  // 16.12 (שירן: "שתקפוץ לי משימה"): תזכורת לפרסם בערוץ שנכנסת לעסקה - בלי המניה, הנוסח מוכן בעמוד הערוץ
  await sendPushToAdmins({ title: '🔔 לפרסם בערוץ: נכנסתי לעסקה', body: 'הנוסח מוכן (בלי שם המניה) - להעתיק ולפרסם', url: '/admin/channel' }, 'announcement').catch(() => {});

  return NextResponse.json({ ok: true, freeEmails });
}
