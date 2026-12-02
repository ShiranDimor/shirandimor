import { supabaseAdmin } from '@/lib/instantLogin';
import { getOrComputeMonthlySnapshot } from '@/lib/revenueSnapshot';
import { sweepReferralRewards } from '@/lib/referrals';
import { getWhatsappSentDates } from '@/lib/mondayContactLog';

// לוח הבקרה של שירן - דף הבית של האדמין (1.12.2026, "מערכת ההפעלה של העסק").
// חמישה מספרים + "מה מחכה לך היום" + הסקירה היומית. הכול מחושב חי מהנתונים בכל טעינה,
// חוץ מ-board_items (פריטים שסוכן חיצוני הוסיף, למשל חיוב שנכשל) ו-daily_reviews (הסקירה).
// עיקרון: ניהול לפי חריגים - ברשימה מופיע רק מה שדורש את שירן, מסודר לפי כסף.

const DAY = 24 * 3600_000;

function digits9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

function isoDaysAgo(days: number) {
  return new Date(Date.now() - days * DAY).toISOString();
}

// תחילת החודש הנוכחי בשעון ישראל, כ-ISO
function israelMonthStartIso() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  return new Date(`${y}-${m}-01T00:00:00+02:00`).toISOString();
}

export type BoardTodayItem = {
  key: string;
  priority: number; // נמוך = דחוף יותר
  title: string;
  people: { name: string; phone?: string | null; note?: string | null }[];
  link?: string;
  boardItemIds?: number[]; // פריטים שמורים שאפשר לסמן כ"טופל"
};

type Profile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: string | null;
  subscription_status: string | null;
  subscription_started_at: string | null;
  subscription_cancelled_at: string | null;
  monthly_price: number | null;
  trial_price_used: boolean | null;
  excluded_from_subscriber_list: boolean | null;
};

// כרגע בחודש ה-₪1 (מי ששילם ₪1 ועבר ל-₪400 כבר משלם רגיל)
function isTrial(p: Profile) {
  // מי שמשלם ₪1 = בחודש הראשון. תאריך ההתחלה מגיע מ"תאריך הרשמה" במאנדיי (גם למי שחזר/ה)
  return Number(p.monthly_price) === 1;
}
// הצטרף דרך מבצע ה-₪1 (גם אם כבר עבר לתשלום מלא)
function everTrial(p: Profile) {
  return Number(p.monthly_price) === 1 || !!p.trial_price_used;
}
const FULL_PRICE = 400;

// תאריך בישראל YYYY-MM-DD
function ilDate(ms: number) {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
}

export type Goal = { key: string; label: string; target: number; unit: string; direction: 'up' | 'down'; current: number | null; status: 'green' | 'yellow' | 'red' | 'none'; expected: number | null; confirmed: boolean };

// הצוות: המשימות המתוזמנות שעובדות בשבילה. maxHours = כמה שעות בלי דיווח עד שזה נחשב "לא רץ"
const AGENTS: { key: string; name: string; ic: string; schedule: string; maxHours: number | null; dept: string; kind: 'agent' | 'auto' }[] = [
  // ניהול
  { key: 'daily_review', name: 'סקירה יומית + קופה (Grow)', ic: '☕', schedule: 'כל בוקר 07:41, א׳-ו׳', maxHours: 50, dept: 'כללי', kind: 'agent' },
  // שיווק
  { key: 'content', name: 'תוכן יומי לסושיאל (עולה אוטומטית)', ic: '✍️', schedule: '06:47, ב׳-ו׳', maxHours: 74, dept: 'שיווק', kind: 'agent' },
  { key: 'live_reels', name: 'רילס מהלייבים', ic: '🎬', schedule: 'אחרי כל לייב', maxHours: null, dept: 'שיווק', kind: 'agent' },
  { key: 'campaigns', name: 'קמפיינר (מודעות מטא)', ic: '🎯', schedule: 'כל ערב 21:37', maxHours: 28, dept: 'שיווק', kind: 'agent' },
  { key: 'marketing_report', name: 'בקרת סושיאל לילית (אורגני)', ic: '🌙', schedule: 'כל לילה 23:40', maxHours: 28, dept: 'שיווק', kind: 'agent' },
  // מכירות
  { key: 'comments', name: 'בדיקת תגובות והודעות', ic: '💬', schedule: '09:43 · 14:43 · 21:43', maxHours: 30, dept: 'מכירות', kind: 'agent' },
  { key: 'auto_meta_leads', name: 'לידים ממטא ← מאנדיי', ic: '📥', schedule: 'כל שעה, באתר', maxHours: null, dept: 'מכירות', kind: 'auto' },
  { key: 'auto_payment_abandon', name: 'התחיל תשלום ולא שילם ← התראה אלייך', ic: '🛒', schedule: 'כל רבע שעה, באתר', maxHours: null, dept: 'מכירות', kind: 'auto' },
  { key: 'email_campaigns', name: 'סוכן מיילים (הדלת פתוחה + סדרה)', ic: '✉️', schedule: 'כל בוקר 10:07', maxHours: 28, dept: 'מכירות', kind: 'agent' },
  { key: 'auto_deadline', name: 'תזכורות "₪1 עד 31.12" ללידים', ic: '⏳', schedule: 'כל שעה, באתר', maxHours: null, dept: 'מכירות', kind: 'auto' },
  // תוכן והדרכה
  { key: 'lessons', name: 'לייב ← שיעור בספרייה (עריכה, כתוביות, העלאה)', ic: '🎓', schedule: 'כל לילה 23:17, בימים שהיה לייב', maxHours: null, dept: 'תוכן', kind: 'agent' },
  // מנויים
  { key: 'monday_sync', name: 'סנכרון מנויים מ-Monday', ic: '🔄', schedule: 'כל בוקר 06:00', maxHours: 28, dept: 'מנויים', kind: 'agent' },
  { key: 'auto_grow_watch', name: 'רשת ביטחון לתשלומי Grow (מהמייל)', ic: '🛟', schedule: 'כל רבע שעה, באתר', maxHours: null, dept: 'מנויים', kind: 'auto' },
  { key: 'auto_welcome', name: 'רצף קליטה למצטרפים חדשים', ic: '👋', schedule: 'אוטומטי, באתר', maxHours: null, dept: 'מנויים', kind: 'auto' },
  { key: 'referral_reminders', name: 'תזכורת חבר מביא חבר לכל המנויים', ic: '🎁', schedule: 'כל חמישי 20:15', maxHours: 8 * 24, dept: 'מנויים', kind: 'agent' },
  { key: 'auto_winback', name: 'רצף החזרה למי שעזב/ה (2 התראות)', ic: '🔁', schedule: 'ימים 21 · 60 אחרי העזיבה', maxHours: null, dept: 'מנויים', kind: 'auto' },
];

// מה חסר בכל מחלקה (ההמלצה שלי - מתעדכן כשנבנה)
const DEPT_GAPS: Record<string, string[]> = {
  'מכירות': ['לידים שהשאירו רק נייד - אין להם ערוץ אוטומטי (רק ווטסאפ ממך). לידים עם התראות מקבלים רצף טיפוח אוטומטי'],
  'תוכן': ['העסקאות והלייבים עצמם עוברים דרכך - זה הערך שלך. ההקלטות עולות לספרייה לבד'],
  'ליווי': ['אין סוכן - כרגע תלמידה אחת, לא צריך'],
};

function goalStatus(current: number | null, target: number, direction: 'up' | 'down'): Goal['status'] {
  if (current == null || !target) return 'none';
  if (direction === 'up') return current >= target ? 'green' : current >= target * 0.75 ? 'yellow' : 'red';
  return current <= target ? 'green' : current <= target * 1.5 ? 'yellow' : 'red';
}

export async function computeBoard() {
  await sweepReferralRewards().catch(() => {});
  const now = Date.now();
  const since7 = isoDaysAgo(7);
  const since14 = isoDaysAgo(14);
  const since56 = isoDaysAgo(56);
  const monthStart = israelMonthStartIso();

  const [profilesRes, planRes, livesRes, attemptsRes, pushRes, draftsRes, mTradesRes, mTasksRes, itemsRes, reviewRes, snapshotsRes,
    goalsRes, mktRes, notifRes, dorRes, referralsRes, decisionsRes, livesSoonRes, runsRes] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, phone, role, subscription_status, subscription_started_at, subscription_cancelled_at, monthly_price, trial_price_used, excluded_from_subscriber_list'),
    supabaseAdmin.from('trading_plan_responses').select('phone, created_at').gte('created_at', since56),
    supabaseAdmin.from('live_registrations').select('phone, is_subscriber, created_at').gte('created_at', since56),
    supabaseAdmin.from('payment_attempts').select('phone_normalized, name, source, created_at, outcome').gte('created_at', since56),
    supabaseAdmin.from('push_subscriptions').select('id, user_id, phone, created_at, invalid_at'),
    supabaseAdmin.from('marketing_posts').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
    supabaseAdmin.from('mentoring_trades').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
    supabaseAdmin.from('mentoring_tasks').select('id', { count: 'exact', head: true }).eq('status', 'done'),
    supabaseAdmin.from('board_items').select('*').is('resolved_at', null).order('priority').order('created_at'),
    supabaseAdmin.from('daily_reviews').select('*').order('review_date', { ascending: false }).limit(1),
    supabaseAdmin.from('monthly_revenue_snapshots').select('month, data').order('month', { ascending: false }).limit(12),
    supabaseAdmin.from('business_goals').select('*').order('sort'),
    supabaseAdmin.from('marketing_daily_reports').select('report_date, metrics, created_at').order('report_date', { ascending: false }).limit(14),
    supabaseAdmin.from('notification_log').select('id, sent_count, audience, created_at').gte('created_at', since7),
    supabaseAdmin.from('support_bot_conversations').select('id, lead_intent, user_type, user_id, created_at').gte('created_at', since7),
    supabaseAdmin.from('referrals').select('id, is_completed, joined_at, created_at, recommended_name, recommended_phone, referrer_name').not('referral_code', 'is', null),
    supabaseAdmin.from('decisions').select('*').order('decided_on', { ascending: false }).order('id', { ascending: false }).limit(60),
    supabaseAdmin.from('lives').select('title, scheduled_at').eq('published', true).gte('scheduled_at', isoDaysAgo(0.5)).lte('scheduled_at', new Date(Date.now() + 2 * DAY).toISOString()).order('scheduled_at'),
    supabaseAdmin.from('agent_runs').select('agent_key, ran_at, status, summary, needs_shiran').gte('ran_at', isoDaysAgo(10)).order('ran_at', { ascending: false }).limit(200),
  ]);

  const profiles = (profilesRes.data || []) as Profile[];
  const members = profiles.filter((p) => p.role !== 'admin' && !p.excluded_from_subscriber_list);
  const active = members.filter((p) => p.subscription_status === 'active');
  const userIdToProfile = new Map(members.map((p) => [p.id, p]));
  const memberPhones = new Set(members.map((p) => digits9(p.phone)).filter(Boolean));

  // ---------- 1. לידים לפי מקור (7 ימים מול 7 הקודמים) ----------
  // ליד = אדם חדש שהשאיר פרטים: שאלון תוכנית מסחר, הרשמה ללייב (לא מנוי), שם+נייד בדף ה-₪1,
  // או הפעלת התראות באתר בלי מנוי. נספר פעם אחת לפי נייד, בתוך כל מקור.
  const pushRows = (pushRes.data || []) as { id: string; user_id: string | null; phone: string | null; created_at: string; invalid_at: string | null }[];
  const leadSources: { label: string; rows: { phone: string | null; created_at: string }[] }[] = [
    { label: 'תוכנית מסחר', rows: (planRes.data || []) as { phone: string | null; created_at: string }[] },
    { label: 'הרשמה ללייב', rows: ((livesRes.data || []) as { phone: string | null; is_subscriber: boolean; created_at: string }[]).filter((r) => !r.is_subscriber) },
    { label: 'דף ₪1', rows: ((attemptsRes.data || []) as { phone_normalized: string | null; created_at: string }[]).map((r) => ({ phone: r.phone_normalized, created_at: r.created_at })) },
    {
      label: 'התראות באתר',
      rows: pushRows
        .filter((r) => r.created_at >= since56 && (!r.user_id || userIdToProfile.get(r.user_id)?.subscription_status !== 'active'))
        .map((r) => ({ phone: r.phone, created_at: r.created_at })),
    },
  ];
  const leadCount = (from: string, to: string | null) => {
    const all = new Set<string>();
    const bySource: { label: string; count: number }[] = [];
    for (const s of leadSources) {
      const set = new Set<string>();
      for (const r of s.rows) {
        if (r.created_at < from || (to && r.created_at >= to)) continue;
        const key = digits9(r.phone) || `${s.label}-${r.created_at}`;
        if (memberPhones.has(key) && s.label !== 'התראות באתר') {
          // מנוי פעיל שנרשם ללייב/מילא שאלון אינו ליד חדש
          const prof = members.find((m) => digits9(m.phone) === key);
          if (prof?.subscription_status === 'active') continue;
        }
        set.add(key);
        all.add(key);
      }
      bySource.push({ label: s.label, count: set.size });
    }
    return { total: all.size, bySource: bySource.filter((b) => b.count > 0).sort((a, b) => b.count - a.count) };
  };
  const leadsNow = leadCount(since7, null);
  const leadsPrev = leadCount(since14, since7);

  // ---------- 2. הרשמות ₪1 ----------
  const trials = members.filter((p) => everTrial(p) && p.subscription_started_at);
  const trialsNow = trials.filter((p) => p.subscription_started_at! >= since7).length;
  const trialsPrev = trials.filter((p) => p.subscription_started_at! >= since14 && p.subscription_started_at! < since7).length;

  // ---------- 3. כמה מה-₪1 המשיכו כמשלמים ----------
  // מי שהתחיל ב-₪1 לפני יותר מ-31 יום כבר עבר את החיוב הראשון. "המשיך" = עדיין פעיל.
  const trialStartedBefore = new Date(now - 31 * DAY).toISOString();
  const eligible = trials.filter((p) => p.subscription_started_at! < trialStartedBefore && p.subscription_started_at! >= '2026-11-01');
  const continued = eligible.filter((p) => p.subscription_status === 'active').length;
  const upcomingCharges = trials
    .filter((p) => p.subscription_status === 'active')
    .map((p) => ({ p, chargeAt: new Date(p.subscription_started_at!).getTime() + 30 * DAY }))
    .filter((x) => x.chargeAt >= now - DAY && x.chargeAt <= now + 7 * DAY)
    .sort((a, b) => a.chargeAt - b.chargeAt);

  // ---------- 4. משלמים והכנסה ----------
  const payingNow = active.filter((p) => !isTrial(p)).length;
  let revenueNow: number | null = null;
  try {
    const snap = await getOrComputeMonthlySnapshot(false);
    revenueNow = (snap as { totalAmount?: number })?.totalAmount ?? null;
  } catch {
    revenueNow = null;
  }
  const snaps = (snapshotsRes.data || []) as { month: string; data: { totalAmount?: number } }[];
  const thisMonthKey = monthStart.slice(0, 7);
  const lastMonthSnap = snaps.find((s) => s.month.slice(0, 7) !== thisMonthKey);
  const revenuePrev = lastMonthSnap?.data?.totalAmount ?? null;

  // ---------- 5. עזבו החודש ----------
  const leftThisMonth = members.filter((p) => p.subscription_cancelled_at && p.subscription_cancelled_at >= monthStart);
  // עזיבה נמדדת על 30 הימים האחרונים (לא מתאפסת ב-1 לחודש)
  const left30 = members.filter((p) => p.subscription_cancelled_at && p.subscription_cancelled_at >= isoDaysAgo(30));
  const churnBase = payingNow + left30.length;
  const churnPct = churnBase > 0 ? Math.round((left30.length / churnBase) * 1000) / 10 : 0;

  // ---------- מה מחכה לך היום ----------
  const today: BoardTodayItem[] = [];

  // פריטים שסוכנים הוסיפו (חיוב שנכשל, בקשת ביטול...) - הכי דחופים כי זה כסף
  const savedItems = (itemsRes.data || []) as { id: number; kind: string; title: string; detail: string | null; person_name: string | null; person_phone: string | null; link: string | null; priority: number }[];
  const kindTitle: Record<string, string> = { failed_charge: 'חיוב שנכשל', retention_offer: 'לעדכן ב-Grow חודש ב-₪200 (נשאר/ה במקום לבטל)', talk_first: 'שוקל/ת לעזוב - ביקש/ה לדבר איתך', cancel_request: 'מנוי שביקש לבטל', referral_reward: 'לתת חודש חינם ב-Grow (חבר מביא חבר)', email_optout: 'ביקשו הסרה מהמיילים (הועברו ל"הסר" במאנדיי)' };
  const kindPriority: Record<string, number> = { failed_charge: 10, retention_offer: 15, talk_first: 18, cancel_request: 20, referral_reward: 25, email_optout: 60 };
  const groupedSaved = new Map<string, typeof savedItems>();
  for (const it of savedItems) groupedSaved.set(it.kind, [...(groupedSaved.get(it.kind) || []), it]);
  for (const [kind, list] of groupedSaved) {
    today.push({
      key: `saved-${kind}`,
      priority: kindPriority[kind] ?? list[0].priority,
      title: kindTitle[kind] || list[0].title,
      people: list.map((it) => ({ name: it.person_name || it.title, phone: it.person_phone, note: it.detail })),
      link: list[0].link || undefined,
      boardItemIds: list.map((it) => it.id),
    });
  }

  // מנוי שההתראות לא מגיעות אליו - אין לו מכשיר תקין, או שלא התקבלה אצלו אף התראה 7 ימים
  const validPushByUser = new Map<string, string[]>();
  for (const r of pushRows) {
    if (r.user_id && !r.invalid_at) validPushByUser.set(r.user_id, [...(validPushByUser.get(r.user_id) || []), r.id]);
  }
  const subIds = pushRows.filter((r) => r.user_id && !r.invalid_at && userIdToProfile.get(r.user_id)?.subscription_status === 'active').map((r) => r.id);
  const receivedSubs = new Set<string>();
  if (subIds.length) {
    const { data: rec } = await supabaseAdmin.from('notification_receipts').select('push_subscription_id').in('push_subscription_id', subIds).gte('received_at', since7);
    for (const r of rec || []) receivedSubs.add(r.push_subscription_id as string);
  }
  const threeDaysAgo = isoDaysAgo(3);
  const noPushNew: Profile[] = [];
  const red: { p: Profile; note: string }[] = [];
  for (const p of active) {
    const subs = validPushByUser.get(p.id) || [];
    const started = p.subscription_started_at || '';
    if (subs.length === 0) {
      if (started && started <= threeDaysAgo && started >= isoDaysAgo(30)) noPushNew.push(p);
      else if (started && started < isoDaysAgo(30)) red.push({ p, note: 'אין התראות פעילות' });
    } else if (!subs.some((id) => receivedSubs.has(id)) && started <= since7) {
      red.push({ p, note: 'ההתראות לא הגיעו אליו שבוע' });
    }
  }
  if (red.length) {
    today.push({ key: 'red', priority: 30, title: 'מנוי באדום', people: red.map(({ p, note }) => ({ name: p.full_name || '-', phone: p.phone, note })), link: '/admin/subscribers' });
  }

  // התחיל תשלום ולא שילם (48 שעות אחרונות)
  const abandoned = ((attemptsRes.data || []) as { phone_normalized: string | null; name: string | null; source: string | null; created_at: string; outcome: string | null }[])
    .filter((a) => a.outcome === 'notified' && a.created_at >= isoDaysAgo(2))
    // מי שבסוף כן נרשם/ה לא מופיע/ה כאן - גם כשהטלפון בטופס הוקלד עם טעות (התאמה לפי טלפון או לפי שם
    // של מנוי/ה שהצטרף/ה אחרי ניסיון התשלום). דוגמה: אביב ונטורה, 1.12 - הקליד 9 ספרות ושילם עם הטלפון הנכון.
    .filter((a) => {
      const ph = (a.phone_normalized || '').replace(/\D/g, '').slice(-9);
      const nm = (a.name || '').replace(/\s+/g, ' ').trim();
      return !members.some((p) => {
        if (ph.length >= 8 && (p.phone || '').replace(/\D/g, '').slice(-9) === ph) return true;
        return !!nm && (p.full_name || '').replace(/\s+/g, ' ').trim() === nm && !!p.subscription_started_at && p.subscription_started_at >= a.created_at.slice(0, 10);
      });
    });
  if (abandoned.length) {
    today.push({ key: 'abandoned', priority: 40, title: 'התחיל תשלום ולא שילם', people: abandoned.map((a) => ({ name: a.name || '-', phone: a.phone_normalized ? (a.phone_normalized.startsWith('0') ? a.phone_normalized : `0${a.phone_normalized}`) : null, note: a.source })) });
  }

  // שימור: מנויים בחודש 2-3 (55-95 יום מההצטרפות) - שם רוב העזיבות קורות (נובמבר: 5 מתוך 10 עזבו
  // אחרי 2-3 חודשים). מי שלא קיבל/ה ממנה הודעה ב-30 הימים האחרונים ("שלחתי ווטסאפ" במאנדיי) - לרשימה
  let sentMap = new Map<string, string>();
  try { sentMap = await getWhatsappSentDates(); } catch { /* מאנדיי לא זמין */ }
  const tenureCheck = active.filter((p) => {
    if (isTrial(p) || !p.subscription_started_at) return false;
    const days = (now - new Date(p.subscription_started_at).getTime()) / DAY;
    if (days < 55 || days > 95) return false;
    const sent = sentMap.get(digits9(p.phone));
    return !sent || sent < ilDate(now - 30 * DAY);
  });
  if (tenureCheck.length) {
    today.push({ key: 'tenure-checkin', priority: 45, title: 'מנויים בחודש 2-3 - זמן להודעה אישית', people: tenureCheck.map((p) => ({ name: p.full_name || '-', phone: p.phone, note: `${Math.round((now - new Date(p.subscription_started_at!).getTime()) / DAY)} ימים במנוי` })), link: '/admin/subscribers' });
  }

  if (noPushNew.length) {
    today.push({ key: 'no-push', priority: 50, title: 'מצטרף חדש בלי התראות', people: noPushNew.map((p) => ({ name: p.full_name || '-', phone: p.phone })), link: '/admin/push-subscriptions' });
  }

  // חבר מביא חבר: חברים שהשאירו פרטים ב-14 הימים האחרונים ועוד לא הצטרפו - לידים חמים
  const refLeads = ((referralsRes.data || []) as { joined_at: string | null; created_at: string; recommended_name: string | null; recommended_phone: string | null; referrer_name: string | null }[])
    .filter((r) => !r.joined_at && r.created_at >= isoDaysAgo(14));
  if (refLeads.length) {
    today.push({ key: 'referral-leads', priority: 35, title: 'ליד מחבר מביא חבר', people: refLeads.map((r) => ({ name: r.recommended_name || '-', phone: r.recommended_phone ? `0${r.recommended_phone}` : null, note: `בהמלצת ${r.referrer_name || 'מנוי/ה'}` })), link: '/admin/subscribers' });
  }

  const drafts = draftsRes.count || 0;
  if (drafts > 0) {
    today.push({ key: 'drafts', priority: 60, title: `${drafts} פוסטים ורילס מחכים לאישור`, people: [], link: '/admin/marketing' });
  }
  const mentoringPending = (mTradesRes.count || 0) + (mTasksRes.count || 0);
  if (mentoringPending > 0) {
    today.push({ key: 'mentoring', priority: 70, title: `${mentoringPending} עסקאות ומשימות של תלמידים מחכות לך`, people: [], link: '/admin/mentoring' });
  }

  today.sort((a, b) => a.priority - b.priority);

  // ================= גרסה 2: יעדים, מגמות, תחזית, שירות, ביטולים, שיווק =================

  // ---------- מגמה של 8 שבועות ----------
  const weeks: { label: string; leads: number; trials: number; left: number }[] = [];
  for (let i = 7; i >= 0; i--) {
    const from = isoDaysAgo((i + 1) * 7);
    const to = i === 0 ? null : isoDaysAgo(i * 7);
    const startMs = now - (i + 1) * 7 * DAY;
    weeks.push({
      label: formatDM(startMs + DAY),
      leads: leadCount(from, to).total,
      trials: trials.filter((p) => p.subscription_started_at! >= from && (!to || p.subscription_started_at! < to)).length,
      left: members.filter((p) => p.subscription_cancelled_at && p.subscription_cancelled_at >= from && (!to || p.subscription_cancelled_at < to)).length,
    });
  }

  // ---------- הכנסה חודשית לאורך זמן ----------
  const mrrSeries = snaps
    .map((x) => ({ m: x.month.slice(0, 7), amount: x.data?.totalAmount ?? 0, count: Number((x.data as { count?: number })?.count ?? 0) }))
    .sort((a, b) => a.m.localeCompare(b.m));
  if (revenueNow != null) {
    const cur = mrrSeries.find((x) => x.m === thisMonthKey);
    if (cur) cur.amount = revenueNow;
  }

  // ---------- תחזית: מי מחויב ב-7 הימים הקרובים ובכמה ----------
  // מנוי רגיל מחויב באותו יום בחודש שבו הצטרף. ₪1 - 30 יום אחרי ההצטרפות, ב-₪400 (הערכה).
  const todayStr = ilDate(now);
  const charges: { name: string; date: string; amount: number; trial: boolean; phone9?: string; sentAt?: string | null }[] = [];
  for (const p of active) {
    if (!p.subscription_started_at) continue;
    const startMs = new Date(p.subscription_started_at).getTime();
    if (isTrial(p)) {
      const d = ilDate(startMs + 30 * DAY);
      charges.push({ name: p.full_name || '-', date: d, amount: FULL_PRICE, trial: true, phone9: digits9(p.phone) });
    } else {
      const day = Number(ilDate(startMs).slice(8, 10));
      const [y, m] = todayStr.split('-').map(Number);
      for (const [yy, mm] of [[y, m], [m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1]]) {
        const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
        const d = `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
        if (d >= todayStr) { charges.push({ name: p.full_name || '-', date: d, amount: Number(p.monthly_price) || FULL_PRICE, trial: false }); break; }
      }
    }
  }
  const in7 = ilDate(now + 7 * DAY);
  const next7 = charges.filter((c) => c.date >= todayStr && c.date <= in7).sort((a, b) => a.date.localeCompare(b.date));
  // "שלחתי ווטסאפ" ממאנדיי (רק קריאה): מי מהחיובים הראשונים כבר קיבל ממנה הודעה ב-10 הימים האחרונים
  try {
    if (next7.some((c) => c.trial)) {
      const sent = sentMap;
      const tenDaysAgo = ilDate(now - 10 * DAY);
      for (const c of next7) {
        const d = c.phone9 ? sent.get(c.phone9) : undefined;
        c.sentAt = d && d >= tenDaysAgo ? d : null;
        // המשימה "לדבר עם X לפני החיוב הראשון" נסגרת לבד כשסימנת במאנדיי
        if (c.trial && c.sentAt) {
          await supabaseAdmin.from('ceo_tasks').update({ done_at: new Date().toISOString() })
            .is('done_at', null).is('deleted_at', null).like('title', `%${c.name}%לפני החיוב הראשון%`);
        }
      }
    }
  } catch { /* מאנדיי לא זמין - פשוט בלי הסימון */ }
  const monthEndStr = (() => { const [y, m] = todayStr.split('-').map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; })();
  const payersMrr = active.filter((p) => !isTrial(p)).reduce((sum, p) => sum + (Number(p.monthly_price) || FULL_PRICE), 0);
  const trialsCharging = charges.filter((c) => c.trial && c.date >= todayStr && c.date <= monthEndStr).length;
  const trialsActive = active.filter(isTrial).length;
  const convRate = eligible.length >= 3 ? continued / eligible.length : 0.6;
  const forecast = {
    next7Total: next7.reduce((sum, c) => sum + c.amount, 0),
    next7,
    payersMrr,
    trialsActive,
    trialsChargingThisMonth: trialsCharging,
    convRateUsed: Math.round(convRate * 100),
    convIsAssumption: eligible.length < 3,
    nextMonthLow: payersMrr,
    nextMonthExpected: Math.round(payersMrr + trialsActive * FULL_PRICE * convRate),
    nextMonthHigh: payersMrr + trialsActive * FULL_PRICE,
  };

  // ---------- שירות ----------
  const reachable = active.filter((p) => (validPushByUser.get(p.id) || []).length > 0).length;
  const reachPct = active.length ? Math.round((reachable / active.length) * 100) : null;
  const notifRows = (notifRes.data || []) as { id: string; sent_count: number | null }[];
  const sent7 = notifRows.reduce((sum, r) => sum + (r.sent_count || 0), 0);
  let received7 = 0;
  if (notifRows.length) {
    const { count } = await supabaseAdmin.from('notification_receipts').select('id', { count: 'exact', head: true }).in('notification_log_id', notifRows.map((r) => r.id));
    received7 = count || 0;
  }
  const dorRows = (dorRes.data || []) as { lead_intent: string | null; user_type: string | null; user_id: string | null }[];
  const service = {
    activeTotal: active.length,
    reachable,
    reachPct,
    notifications7: notifRows.length,
    deliveryPct: sent7 > 0 ? Math.min(100, Math.round((received7 / sent7) * 100)) : null,
    red: red.length,
    noPushNew: noPushNew.length,
    mentoringPending,
    dorChats7: dorRows.length,
    dorLeads7: dorRows.filter((r) => r.user_type === 'lead_new').length,
    referralsJoined: ((referralsRes.data || []) as { joined_at: string | null }[]).filter((r) => r.joined_at).length,
    referralsDue: savedItems.filter((i) => i.kind === 'referral_reward').length,
  };

  // ---------- ביטולים ----------
  const failedCharges = savedItems.filter((i) => i.kind === 'failed_charge').length;
  const cancelRequests = savedItems.filter((i) => i.kind === 'cancel_request').length;
  const churnInfo = {
    left: left30.length,
    pct: churnPct,
    names: left30.map((p) => p.full_name || '-'),
    failedCharges,
    cancelRequests,
    trialsAtRisk7: next7.filter((c) => c.trial).length,
    moneyAtRisk7: next7.filter((c) => c.trial).reduce((sum, c) => sum + c.amount, 0),
    // מתי עוזבים: ותק בחודשים של מי שעזב ב-30 יום (חודש 1 · 2-3 · 4-6 · 7-12 · שנה+)
    tenure: (() => {
      const b = [0, 0, 0, 0, 0];
      for (const p of left30) {
        if (!p.subscription_started_at) continue;
        const m = (new Date(p.subscription_cancelled_at!).getTime() - new Date(p.subscription_started_at).getTime()) / (30.4 * DAY);
        b[m < 1.5 ? 0 : m < 3.5 ? 1 : m < 6.5 ? 2 : m < 12.5 ? 3 : 4]++;
      }
      return b;
    })(),
    // נכנסו ב-30 יום: הצטרפו ב-₪1, ומשלמים חדשים (מלא ישר, או ₪1 שעבר לתשלום מלא)
    joined30: members.filter((p) => p.subscription_started_at && p.subscription_started_at >= isoDaysAgo(30)).length,
    newPaying30: active.filter((p) => !isTrial(p) && p.subscription_started_at && (
      everTrial(p) ? p.subscription_started_at >= isoDaysAgo(60) : p.subscription_started_at >= isoDaysAgo(30))).length,
  };

  // ---------- שיווק (מהדוח היומי של סוכן השיווק) ----------
  type Mkt = { report_date: string; created_at: string; metrics: Record<string, number | null> | null };
  const mkt = ((mktRes.data || []) as Mkt[]).slice().sort((a, b) => a.report_date.localeCompare(b.report_date));
  const last7 = mkt.slice(-7).filter((r) => r.report_date >= '2026-11-29'); // רק הקמפיין הנוכחי (מ-29.11)
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const spend7 = Math.round(last7.reduce((sum, r) => sum + num(r.metrics?.ads_spend), 0));
  const adSubs7 = last7.reduce((sum, r) => sum + num(r.metrics?.ads_subscribers), 0);
  const lastM = mkt[mkt.length - 1]?.metrics || null;
  const marketing = {
    reportDate: mkt[mkt.length - 1]?.report_date || null,
    spend7,
    adSubs7,
    costPerSub: adSubs7 > 0 ? Math.round(spend7 / adSubs7) : null,
    followers: lastM ? num(lastM.followers) : null,
    followers7: lastM ? num(lastM.followers_change_7d) : null,
    paymentCompletion7: lastM && lastM.payment_completion_7d_pct != null ? num(lastM.payment_completion_7d_pct) : null,
    daily: mkt.map((r) => ({ date: r.report_date, spend: Math.round(num(r.metrics?.ads_spend)), subs: num(r.metrics?.new_subscribers), adSubs: num(r.metrics?.ads_subscribers), reach: num(r.metrics?.reach) })),
  };

  // ---------- יעדים ----------
  const trialsThisMonth = trials.filter((p) => p.subscription_started_at! >= monthStart).length;
  const currentByKey: Record<string, number | null> = {
    mrr: revenueNow,
    paying: payingNow,
    trials_month: trialsThisMonth,
    conversion: eligible.length ? Math.round((continued / eligible.length) * 100) : null,
    churn: churnPct,
    cost_per_sub: marketing.costPerSub,
    reach: reachPct,
    leads_week: leadsNow.total,
  };
  // יעד מצטבר-חודשי (paced) נמדד מול מה שהיה צריך להיות עד היום, לא מול סוף החודש
  const [ty, tm, td] = ilDate(now).split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const monthFrac = td / daysInMonth;
  const goals: Goal[] = ((goalsRes.data || []) as { key: string; label: string; target: number; unit: string; direction: 'up' | 'down'; paced: boolean; confirmed_at: string | null }[]).map((g) => {
    const current = currentByKey[g.key] ?? null;
    const target = Number(g.target);
    const expectedRaw = g.paced ? target * monthFrac : null;
    const expected = expectedRaw != null ? Math.round(expectedRaw * 10) / 10 : null;
    // בימים הראשונים של החודש: 0 מול צפי קטן מ-1 זה עדיין בקצב
    const status = g.paced
      ? (current == null ? 'none' : current >= Math.floor(expectedRaw!) ? 'green' : current >= expectedRaw! * 0.75 ? 'yellow' : 'red')
      : goalStatus(current, target, g.direction);
    return { key: g.key, label: g.label, target, unit: g.unit, direction: g.direction, current, status, expected, confirmed: !!g.confirmed_at };
  });

  // ---------- הצוות (סוכנים) ----------
  type Run = { agent_key: string; ran_at: string; status: string; summary: string | null; needs_shiran: boolean };
  const runs = (runsRes.data || []) as Run[];
  const reviewRow = (reviewRes.data || [])[0] as { updated_at?: string; created_at?: string } | undefined;
  // סוכנים שעוד לא כותבים ל-agent_runs: מזהים ריצה לפי מה שהם יוצרים
  const { data: lastDaily } = await supabaseAdmin.from('marketing_posts').select('created_at').like('topic', 'יומי%').order('created_at', { ascending: false }).limit(1);
  const fallbackRun: Record<string, string | undefined> = {
    content: (lastDaily || [])[0]?.created_at as string | undefined,
    daily_review: reviewRow?.updated_at || reviewRow?.created_at,
    marketing_report: mkt[mkt.length - 1]?.created_at,
  };
  const team = AGENTS.map((a) => {
    const last = runs.find((r) => r.agent_key === a.key);
    const lastAt = last?.ran_at || fallbackRun[a.key] || null;
    const ageH = lastAt ? (now - new Date(lastAt).getTime()) / 3600_000 : null;
    const late = a.maxHours != null && ageH != null && ageH > a.maxHours;
    const state = !lastAt ? 'none' : late ? 'late' : last?.status === 'error' ? 'error' : last?.status === 'warn' ? 'warn' : 'ok';
    const st = a.kind === 'auto' ? 'auto' : state;
    return { key: a.key, name: a.name, ic: a.ic, schedule: a.schedule, dept: a.dept, kind: a.kind, lastAt, state: st, summary: last?.summary || null, needsShiran: !!last?.needs_shiran, runs7: runs.filter((r) => r.agent_key === a.key && r.ran_at >= isoDaysAgo(7)).length };
  });
  const teamGaps = DEPT_GAPS;

  const decisions = (decisionsRes.data || []) as { id: number; decided_on: string; title: string; detail: string | null; area: string | null; status: string; source: string | null }[];

  const livesSoon = ((livesSoonRes.data || []) as { title: string; scheduled_at: string }[]).map((l) => ({
    title: l.title,
    at: l.scheduled_at,
    day: ilDate(new Date(l.scheduled_at).getTime()) === ilDate(now) ? 'היום' : ilDate(new Date(l.scheduled_at).getTime()) === ilDate(now + DAY) ? 'מחר' : 'מחרתיים',
    time: new Date(l.scheduled_at).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }),
  }));

  return {
    goals,
    team,
    teamGaps,
    livesSoon,
    decisions,
    weeks,
    mrrSeries,
    forecast,
    service,
    churnInfo,
    marketing,
    kpis: {
      leads: { now: leadsNow.total, prev: leadsPrev.total, bySource: leadsNow.bySource, pushOnly: leadsNow.bySource.find((b) => b.label === 'התראות באתר')?.count || 0 },
      trials: { now: trialsNow, prev: trialsPrev },
      trialConversion: {
        eligible: eligible.length,
        continued,
        upcoming: upcomingCharges.map(({ p, chargeAt }) => ({ name: p.full_name || '-', date: new Date(chargeAt).toISOString().slice(0, 10) })),
      },
      paying: { now: payingNow, trialsActive: active.filter(isTrial).length, revenueNow, revenuePrev },
      churn: { left: leftThisMonth.length, pct: churnPct, names: leftThisMonth.map((p) => p.full_name || '-') },
    },
    today,
    review: (reviewRes.data || [])[0] || null,
  };
}

function formatDM(ms: number) {
  const d = ilDate(ms);
  return `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}`;
}

export async function updateGoalTarget(key: string, target: number) {
  if (!key || !Number.isFinite(target) || target < 0) return;
  const ts = new Date().toISOString();
  await supabaseAdmin.from('business_goals').update({ target, updated_at: ts, confirmed_at: ts }).eq('key', key);
}

export async function confirmAllGoals() {
  await supabaseAdmin.from('business_goals').update({ confirmed_at: new Date().toISOString() }).is('confirmed_at', null);
}

export async function resolveBoardItems(ids: number[]) {
  if (!ids.length) return;
  await supabaseAdmin.from('board_items').update({ resolved_at: new Date().toISOString() }).in('id', ids);
}
