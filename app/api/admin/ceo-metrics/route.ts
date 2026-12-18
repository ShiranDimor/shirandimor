import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { normalizePhone, normalizeEmail } from '@/lib/subscriberStatus';
import { countPushRecipients } from '@/lib/webPush';

// נתונים לגרפים של לוח המנכ"לית (שירן, 3.12: "פחות מילים, יותר גרפים ותרשימים").
// הכל מחושב מהטבלאות האמיתיות - אין מספר מומצא. מה שאין לו מקור מוחזר כ-null.
async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

const DAY = 864e5;
const ilDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const short = (key: string) => { const [, m, d] = key.split('-'); return `${Number(d)}.${Number(m)}`; };

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const now = Date.now();
  const since60 = new Date(now - 60 * DAY).toISOString();
  const since14 = new Date(now - 14 * DAY).toISOString();

  const [profilesRes, snapsRes, goalsRes, funnelRes, attemptsRes, pushRes, livesRes, runsRes, allPushRes] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, role, subscription_status, subscription_started_at, subscription_cancelled_at, monthly_price, excluded_from_subscriber_list'),
    supabaseAdmin.from('monthly_revenue_snapshots').select('month, data').order('month', { ascending: true }),
    supabaseAdmin.from('business_goals').select('key, label, target, unit, direction, sort').order('sort'),
    supabaseAdmin.from('funnel_events').select('event_name, created_at').gte('created_at', since14),
    supabaseAdmin.from('payment_attempts').select('created_at, outcome').gte('created_at', since14),
    supabaseAdmin.from('push_subscriptions').select('user_id').is('invalid_at', null).not('user_id', 'is', null),
    supabaseAdmin.from('live_registrations').select('created_at, is_subscriber').gte('created_at', since14),
    supabaseAdmin.from('agent_runs').select('agent_key, status, summary, ran_at').gte('ran_at', new Date(now - 4 * DAY).toISOString()).order('ran_at', { ascending: false }),
    supabaseAdmin.from('push_subscriptions').select('user_id, endpoint, email, phone').is('invalid_at', null),
  ]);

  const people = (profilesRes.data || []).filter((p) => p.role !== 'admin' && !p.excluded_from_subscriber_list);
  const active = people.filter((p) => p.subscription_status === 'active');
  const started = (p: any) => (p.subscription_started_at ? new Date(p.subscription_started_at).getTime() : null);
  const cancelled = (p: any) => (p.subscription_cancelled_at ? new Date(p.subscription_cancelled_at).getTime() : null);

  // הכנסה חודשית לפי תמונות החודש (אותו חישוב של "מנויים מאושרים" - מול מאנדיי)
  const snaps = (snapsRes.data || []).map((s: any) => ({ month: s.month as string, mrr: Number(s.data?.totalAmount) || 0, count: Number(s.data?.count) || 0, items: (s.data?.items || []) as { price: number }[] }));
  const cur = snaps[snaps.length - 1];
  const prev = snaps[snaps.length - 2];
  const paying = cur ? cur.items.filter((i) => Number(i.price) >= 200).length : null;
  const trials = cur ? cur.items.filter((i) => Number(i.price) <= 1).length : null;
  // 18.12 (תוכנית 30 יום): הרשמות ל-₪1 ב-7 ימים אחרונים - מהאתר, בלי מאנדיי (יעד 6 בשבוע)
  const trials7 = people.filter((p) => { const s = started(p); return s !== null && s >= now - 7 * DAY && Number(p.monthly_price) <= 1; }).length;
  const mrrSeries = snaps.slice(-8).map((s) => ({ label: `${Number(s.month.slice(5, 7))}/${s.month.slice(2, 4)}`, value: s.mrr }));

  // מנויים פעילים לאורך 45 יום (לפי תאריכי הצטרפות/עזיבה)
  const subsDaily: { label: string; value: number }[] = [];
  for (let i = 44; i >= 0; i--) {
    const t = now - i * DAY;
    const n = people.filter((p) => { const s = started(p); const c = cancelled(p); return s !== null && s <= t && (c === null || c > t) && (p.subscription_status === 'active' || c !== null); }).length;
    subsDaily.push({ label: short(ilDate(new Date(t))), value: n });
  }

  // הצטרפו מול עזבו - 8 שבועות אחרונים
  const weekly: { label: string; joins: number; leaves: number }[] = [];
  for (let w = 7; w >= 0; w--) {
    const end = now - w * 7 * DAY; const start = end - 7 * DAY;
    weekly.push({
      label: short(ilDate(new Date(start + DAY))),
      joins: people.filter((p) => { const s = started(p); return s !== null && s > start && s <= end; }).length,
      leaves: people.filter((p) => { const c = cancelled(p); return c !== null && c > start && c <= end; }).length,
    });
  }

  // לידים מהאתר - 14 יום, לפי סוג
  const fe = funnelRes.data || [];
  const days: string[] = [];
  for (let i = 13; i >= 0; i--) days.push(ilDate(new Date(now - i * DAY)));
  const byDay = (rows: { created_at: string }[]) => days.map((d) => rows.filter((r) => ilDate(new Date(r.created_at)) === d).length);
  const plan = byDay(fe.filter((e) => e.event_name === 'trading_plan_started'));
  const live = byDay((livesRes.data || []).filter((r: any) => !r.is_subscriber));
  const pay = byDay((attemptsRes.data || []) as any);
  const mentoring = byDay(fe.filter((e) => e.event_name === 'mentoring_form_started'));
  // הרשמה להתראות במייל מהאתר (קמפיין ההתראות מ-16.12) - בלי זה "לידים השבוע" לא ספר את ערוץ הלידים המרכזי
  const { data: alertSignups } = await supabaseAdmin.from('free_alert_emails').select('created_at').gte('created_at', new Date(now - 14 * DAY).toISOString());
  const alerts = byDay((alertSignups || []) as { created_at: string }[]);
  const leadsDaily = days.map((d, i) => ({ label: short(d), plan: plan[i], live: live[i], pay: pay[i], mentoring: mentoring[i], alerts: alerts[i] }));
  const sum = (a: number[], from: number, to: number) => a.slice(from, to).reduce((x, y) => x + y, 0);
  const leads7 = sum(plan, 7, 14) + sum(live, 7, 14) + sum(pay, 7, 14) + sum(mentoring, 7, 14) + sum(alerts, 7, 14);
  const leadsPrev7 = sum(plan, 0, 7) + sum(live, 0, 7) + sum(pay, 0, 7) + sum(mentoring, 0, 7) + sum(alerts, 0, 7);

  // משפך 7 ימים
  const since7 = now - 7 * DAY;
  const fe7 = fe.filter((e) => new Date(e.created_at).getTime() >= since7);
  const visits = fe7.filter((e) => ['social_landing_view', 'ad_landing_page_view', 'mentoring_page_view'].includes(e.event_name)).length;
  const clicks = fe7.filter((e) => e.event_name === 'payment_link_click').length;
  const joined7 = people.filter((p) => { const s = started(p); return s !== null && s >= since7; }).length;
  // מבקרים באתר (page_views, מ-10.12) - מחליף את "כניסות לדפי נחיתה" ברגע שיש נתונים
  const { data: traffic } = await supabaseAdmin.rpc('traffic_summary');
  const tr = (traffic || null) as null | { week: number; subscribePage: number; since: string | null };
  const funnel = tr?.since ? [
    { label: 'מבקרים באתר', value: tr.week },
    { label: 'הגיעו לדף ההרשמה', value: tr.subscribePage },
  ] : [
    { label: 'כניסות לדפי נחיתה', value: visits },
    { label: 'לחצו על ₪1', value: clicks },
    { label: 'הצטרפו', value: joined7 },
  ];

  // עזיבה ב-30 יום, הצטרפויות החודש, התראות
  const since30 = now - 30 * DAY;
  const left30 = people.filter((p) => { const c = cancelled(p); return c !== null && c >= since30; }).length;
  const base30 = active.length + left30;
  const churnPct = base30 ? Math.round((left30 / base30) * 1000) / 10 : null;
  const monthStart = new Date(`${ilDate(new Date()).slice(0, 8)}01T00:00:00+02:00`).getTime();
  // הצטרפויות ב-₪1 החודש = מי שהתחיל החודש עם מחיר ₪1 בלבד (שירן 3.12: הספירה הקודמת כללה גם
  // מנוי ₪400 שהופעל מחדש ובוטל באותה דקה - זה לא הצטרפות). אפשר ללחוץ על הכרטיס ולראות את השמות
  const joinsMonthList = people
    .filter((p) => { const s = started(p); return s !== null && s >= monthStart && Number(p.monthly_price) <= 1; })
    .sort((a, b) => (started(b) || 0) - (started(a) || 0))
    .map((p) => {
      const c = cancelled(p); const s0 = started(p) as number;
      const gone = p.subscription_status !== 'active';
      const days = c ? Math.max(1, Math.round((c - s0) / DAY)) : null;
      return { id: String(p.id), name: String(p.full_name || 'ללא שם'), active: !gone, sub: `${short(ilDate(new Date(s0)))}${gone ? ` · ביטל${days ? ` אחרי ${days} ימים` : ''} - לא נספר` : ''}` };
    });
  // נספרים רק מי שעדיין מנוי (שירן 9.12, ליאור סידס ביטל אחרי 3 ימים): היעד הוא מצטרפים שנשארים.
  // מי שביטל מופיע ברשימה בלחיצה (שקיפות) ונספר ב"עזבו", לא פעמיים
  const joinsMonth = joinsMonthList.filter((x) => x.active).length;
  // מנויים בחודש ₪1 (פעילים) - גם הם מנויים לכל דבר (שירן 4.12). בלחיצה על כרטיס המנויים: מי ומתי החיוב הראשון
  const trialList = active
    .filter((p) => Number(p.monthly_price) <= 1 && started(p) !== null)
    .sort((a, b) => (started(a) || 0) - (started(b) || 0))
    .map((p) => ({ id: String(p.id), name: String(p.full_name || 'ללא שם'), sub: `חודש ₪1 · חיוב ראשון ${short(ilDate(new Date((started(p) as number) + 30 * DAY)))}` }));
  const left30List = people
    .filter((p) => { const c = cancelled(p); return c !== null && c >= since30; })
    .sort((a, b) => (cancelled(b) || 0) - (cancelled(a) || 0))
    .map((p) => ({ id: String(p.id), name: String(p.full_name || 'ללא שם'), sub: `עזב ב-${short(ilDate(new Date(cancelled(p) as number)))}` }));
  const pushUsers = new Set((pushRes.data || []).map((r: any) => r.user_id));
  const reachPct = active.length ? Math.round((active.filter((p) => pushUsers.has(p.id)).length / active.length) * 100) : null;

  // מי שמקבל התראות ולא מנוי (שירן 6.12: "נתון מאוד חשוב") - לידים שאפשר להגיע אליהם בלחיצה.
  // לפי מכשיר/משתמש ייחודי; לא נספרים מנויים פעילים, אדמין וחשבונות בדיקה
  const notLead = new Set((profilesRes.data || []).filter((p: any) => p.role === 'admin' || p.excluded_from_subscriber_list || p.subscription_status === 'active').map((p: any) => p.id));
  // 17.12 (שירן: "רשום 50 אבל בפועל 31"): סופרים אנשים ולא מכשירים - בדיוק כמו עמוד ההתראות
  // (ליד בלי חשבון לפי טלפון/מייל מנורמלים, כך שאותו אדם מכמה מכשירים נספר פעם אחת)
  const leadPushOnly = new Set((allPushRes.data || []).filter((r: any) => !r.user_id || !notLead.has(r.user_id)).map((r: any) => {
    if (r.user_id) return `u:${r.user_id}`;
    const ph = normalizePhone(r.phone), em = normalizeEmail(r.email);
    // מכשיר בלי טלפון ובלי מייל (נרשם לפני שהפרטים היו חובה) - לא יודעים מי זה, ייתכן שאחד מהאחרים: לא נספר
    return ph || em ? `c:${ph}|${em}` : null;
  }).filter(Boolean)).size;
  // 16.12: מאז שהלידים נרשמים קודם במייל - נספרים גם מי שמקבלים את העדכונים במייל (ולא מנויים)
  const { data: freeEmails } = await supabaseAdmin.from('free_alert_emails').select('email').is('unsubscribed_at', null);
  const { data: memberEmails } = await supabaseAdmin.from('profiles').select('email').eq('subscription_status', 'active');
  const memberSet = new Set((memberEmails || []).map((m: any) => String(m.email || '').toLowerCase()).filter(Boolean));
  // מי שיש לו גם התראה וגם מייל נספר פעם אחת
  const pushEmails = new Set((allPushRes.data || []).map((r: any) => String(r.email || '').toLowerCase()).filter(Boolean));
  const leadEmail = (freeEmails || []).filter((r: any) => { const e = String(r.email || '').toLowerCase(); return !memberSet.has(e) && !pushEmails.has(e); }).length;
  // 17.12 (שירן: "ה-12 לא מקבלים את ההודעה מהאתר"): המספר הראשי = מי שמקבל התראה לנייד; המייל בנפרד
  const pushCount = await countPushRecipients();
  void leadPushOnly;
  const leadPush = pushCount.nonSubscribers;

  // עוקבים בערוץ הווטסאפ - אין דרך לקרוא את זה אוטומטית (ושום דבר לא מתחבר לווטסאפ), שירן מעדכנת ידנית בעמוד הערוץ
  const { data: chKv } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'channel_followers').maybeSingle();
  const channelFollowers = chKv?.value && /^\d+$/.test(chKv.value) ? Number(chKv.value) : null;

  const current: Record<string, number | null> = {
    channel_followers: channelFollowers,
    lead_push: leadPush,
    mrr: cur ? cur.mrr : null,
    paying,
    trials_month: joinsMonth,
    churn: churnPct,
    reach: reachPct,
    leads_week: leads7,
    conversion: null,
    cost_per_sub: null,
  };
  const goals = (goalsRes.data || []).map((g: any) => ({ key: g.key, label: g.label, target: Number(g.target), unit: g.unit || '', direction: g.direction, current: current[g.key] ?? null }));

  const latest = new Map<string, { status: string; ran_at: string; summary: string | null }>();
  (runsRes.data || []).forEach((r: any) => { if (!latest.has(r.agent_key)) latest.set(r.agent_key, r); });
  const AGENTS: [string, string, number][] = [
    ['daily_review', 'סקירה יומית', 50], ['monday_sync', 'סנכרון מאנדיי', 28], ['content', 'תוכן יומי', 74], ['campaigns', 'קמפיינר', 28],
    ['marketing_report', 'בקרת סושיאל', 28], ['comments', 'תגובות והודעות', 14], ['email_campaigns', 'מיילים', 28], ['lessons', 'לייב ← ספרייה', 9999], ['claude_tasks', 'משימות ל-Claude', 26], ['retention', 'סוכן השימור', 50],
  ];
  const agents = AGENTS.map(([key, name, maxH]) => {
    const r = latest.get(key);
    // סוכן שעוד לא רץ אף פעם (למשל נוצר היום) - "עוד לא רץ", לא תקלה. warn = רץ אבל דיווח על משהו לבדוק
    const late = !!r && now - new Date(r.ran_at).getTime() > maxH * 3600e3;
    const state = !r ? 'idle' : r.status === 'error' ? 'error' : late ? 'late' : r.status === 'warn' ? 'warn' : 'ok';
    return { key, name, lastRan: r?.ran_at || null, summary: r?.summary || null, state };
  });

  // מצב כל תחום עסק - מדד אמיתי אחד לכל תחום (לא ספירת משימות)
  const [tradesRes, mentoringRes] = await Promise.all([
    supabaseAdmin.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    supabaseAdmin.from('mentoring_trades').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
  ]);
  const okAgents = agents.filter((a) => a.state !== 'error' && a.state !== 'late').length;
  const warnAgents = agents.filter((a) => a.state === 'warn').length;
  const lvl = (good: boolean, warn: boolean) => (good ? 'good' : warn ? 'warn' : 'bad');
  const areas: Record<string, { metric: string; state: 'good' | 'warn' | 'bad' }> = {
    'מנויים ושימור לקוחות': { metric: `${active.length} פעילים · עזיבה ${churnPct ?? '—'}% ב-30 יום`, state: lvl((churnPct ?? 0) <= 6, (churnPct ?? 0) <= 12) },
    'שיווק ותוכן': { metric: `${leads7} לידים השבוע · ${clicks} לחיצות על ₪1`, state: lvl(leads7 >= 25, leads7 >= 12) },
    'תיק המסחר והתכנים': { metric: `${tradesRes.count ?? 0} עסקאות פתוחות בתיק`, state: (tradesRes.count ?? 0) > 0 ? 'good' : 'warn' },
    'ליווי אישי ומסלולים': { metric: (mentoringRes.count ?? 0) > 0 ? `${mentoringRes.count} עסקאות של תלמידים מחכות לניתוח שלך` : 'אין עסקאות שמחכות לניתוח', state: (mentoringRes.count ?? 0) > 0 ? 'warn' : 'good' },
    'תפעול וטכנולוגיה': { metric: okAgents === agents.length ? `כל ${agents.length} הסוכנים רצים${warnAgents ? ` · ${warnAgents} דיווחו על משהו לבדוק` : ''}` : `${agents.length - okAgents} מתוך ${agents.length} סוכנים לא רצו בזמן`, state: agents.some((a) => a.state === 'error') ? 'bad' : okAgents < agents.length ? 'warn' : 'good' },
  };

  return NextResponse.json({
    areas,
    lists: { trials_month: joinsMonthList, churn: left30List, paying: trialList },
    kpi: { leadEmailOnly: leadEmail, pushSubscribers: pushCount.subscribers, mrr: cur?.mrr ?? null, mrrPrev: prev?.mrr ?? null, paying, trials, trials7, active: active.length, churnPct, left30, joinsMonth, leads7, leadsPrev7, reachPct },
    goals, mrrSeries, subsDaily, weekly, leadsDaily, funnel, agents, traffic: traffic || null,
  });
}
