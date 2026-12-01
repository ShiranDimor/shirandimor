import { supabaseAdmin } from '@/lib/instantLogin';
import { getOrComputeMonthlySnapshot } from '@/lib/revenueSnapshot';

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

function isTrial(p: Profile) {
  return Number(p.monthly_price) === 1 || !!p.trial_price_used;
}

export async function computeBoard() {
  const now = Date.now();
  const since7 = isoDaysAgo(7);
  const since14 = isoDaysAgo(14);
  const monthStart = israelMonthStartIso();

  const [profilesRes, planRes, livesRes, attemptsRes, pushRes, draftsRes, mTradesRes, mTasksRes, itemsRes, reviewRes, snapshotsRes] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, phone, role, subscription_status, subscription_started_at, subscription_cancelled_at, monthly_price, trial_price_used, excluded_from_subscriber_list'),
    supabaseAdmin.from('trading_plan_responses').select('phone, created_at').gte('created_at', since14),
    supabaseAdmin.from('live_registrations').select('phone, is_subscriber, created_at').gte('created_at', since14),
    supabaseAdmin.from('payment_attempts').select('phone_normalized, name, source, created_at, outcome').gte('created_at', since14),
    supabaseAdmin.from('push_subscriptions').select('id, user_id, phone, created_at, invalid_at'),
    supabaseAdmin.from('marketing_posts').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
    supabaseAdmin.from('mentoring_trades').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
    supabaseAdmin.from('mentoring_tasks').select('id', { count: 'exact', head: true }).eq('status', 'done'),
    supabaseAdmin.from('board_items').select('*').is('resolved_at', null).order('priority').order('created_at'),
    supabaseAdmin.from('daily_reviews').select('*').order('review_date', { ascending: false }).limit(1),
    supabaseAdmin.from('monthly_revenue_snapshots').select('month, data').order('month', { ascending: false }).limit(2),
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
        .filter((r) => r.created_at >= since14 && (!r.user_id || userIdToProfile.get(r.user_id)?.subscription_status !== 'active'))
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
  const trials = members.filter((p) => isTrial(p) && p.subscription_started_at);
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
  const churnBase = payingNow + leftThisMonth.length;
  const churnPct = churnBase > 0 ? Math.round((leftThisMonth.length / churnBase) * 1000) / 10 : 0;

  // ---------- מה מחכה לך היום ----------
  const today: BoardTodayItem[] = [];

  // פריטים שסוכנים הוסיפו (חיוב שנכשל, בקשת ביטול...) - הכי דחופים כי זה כסף
  const savedItems = (itemsRes.data || []) as { id: number; kind: string; title: string; detail: string | null; person_name: string | null; person_phone: string | null; link: string | null; priority: number }[];
  const kindTitle: Record<string, string> = { failed_charge: 'חיוב שנכשל', cancel_request: 'מנוי שביקש לבטל' };
  const kindPriority: Record<string, number> = { failed_charge: 10, cancel_request: 20 };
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
    .filter((a) => a.outcome === 'notified' && a.created_at >= isoDaysAgo(2));
  if (abandoned.length) {
    today.push({ key: 'abandoned', priority: 40, title: 'התחיל תשלום ולא שילם', people: abandoned.map((a) => ({ name: a.name || '-', phone: a.phone_normalized ? `0${a.phone_normalized}` : null, note: a.source })) });
  }

  if (noPushNew.length) {
    today.push({ key: 'no-push', priority: 50, title: 'מצטרף חדש בלי התראות', people: noPushNew.map((p) => ({ name: p.full_name || '-', phone: p.phone })), link: '/admin/push-subscriptions' });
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

  return {
    kpis: {
      leads: { now: leadsNow.total, prev: leadsPrev.total, bySource: leadsNow.bySource },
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

export async function resolveBoardItems(ids: number[]) {
  if (!ids.length) return;
  await supabaseAdmin.from('board_items').update({ resolved_at: new Date().toISOString() }).in('id', ids);
}
