'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { supabase } from '@/lib/supabase';

// לוח הבקרה של שירן (דף הבית של האדמין) - קוקפיט במסך אחד, בלי גלילה.
// סדר: משפט מצב → 4 מספרים → מסע הלקוח (עם הדליפה) + היום שלך → 3 גרפים → 6 מחלקות.
// כל מחלקה נפתחת במגירה צדדית עם הפירוט, האנשים והלינקים לעמודים.
// הנתונים: /api/admin/board (lib/board.ts), המשימות: /api/admin/tasks (טבלת ceo_tasks).

type Goal = { key: string; label: string; target: number; unit: string; direction: 'up' | 'down'; current: number | null; status: 'green' | 'yellow' | 'red' | 'none'; expected?: number | null; confirmed?: boolean };
type TeamMember = { key: string; name: string; ic: string; schedule: string; dept?: string; kind?: 'agent' | 'auto'; lastAt: string | null; state: 'ok' | 'warn' | 'error' | 'late' | 'none' | 'auto'; summary: string | null; needsShiran: boolean; runs7: number };
type Decision = { id: number; decided_on: string; title: string; detail: string | null; area: string | null; status: string; source: string | null };

export type BoardData = {
  kpis: {
    leads: { now: number; prev: number; bySource: { label: string; count: number }[]; pushOnly?: number };
    trials: { now: number; prev: number };
    trialConversion: { eligible: number; continued: number; upcoming: { name: string; date: string }[] };
    paying: { now: number; trialsActive: number; revenueNow: number | null; revenuePrev: number | null };
    churn: { left: number; pct: number; names: string[] };
  };
  goals: Goal[];
  team?: TeamMember[];
  teamGaps?: Record<string, string[]>;
  decisions?: Decision[];
  weeks: { label: string; leads: number; trials: number; left: number }[];
  mrrSeries: { m: string; amount: number; count: number }[];
  forecast: {
    next7Total: number; next7: { name: string; date: string; amount: number; trial: boolean; sentAt?: string | null }[];
    payersMrr: number; trialsActive: number; trialsChargingThisMonth: number; convRateUsed: number; convIsAssumption: boolean;
    nextMonthLow: number; nextMonthExpected: number; nextMonthHigh: number;
  };
  service: { activeTotal: number; reachable: number; reachPct: number | null; notifications7: number; deliveryPct: number | null; red: number; noPushNew: number; mentoringPending: number; dorChats7: number; dorLeads7: number; referralsJoined?: number; referralsDue?: number };
  churnInfo: { tenure?: number[]; joined30?: number; newPaying30?: number; left: number; pct: number; names: string[]; failedCharges: number; cancelRequests: number; trialsAtRisk7: number; moneyAtRisk7: number };
  marketing: { reportDate: string | null; spend7: number; adSubs7: number; costPerSub: number | null; followers: number | null; followers7: number | null; paymentCompletion7: number | null; daily: { date: string; spend: number; subs: number; adSubs: number; reach: number }[] };
  today: { key: string; title: string; people: { name: string; phone?: string | null; note?: string | null }[]; link?: string; boardItemIds?: number[] }[];
  livesSoon?: { title: string; at: string; day: string; time: string }[];
  review: { review_date: string; headline: string; calendar?: string | null; numbers: string | null; agents_did: string | null; social_ads: string | null; decision: string | null; weekly: string | null } | null;
};

type Task = { id: number; title: string; note: string | null; dept: string | null; due_date: string | null; source: string | null; urgent?: boolean };

// צבע ואייקון לכל מחלקה - אותם צבעים בכל הבורד
export const DEPTS: Record<string, { c: string; ic: string }> = {
  'שיווק': { c: 'var(--c-mkt)', ic: '📣' },
  'מכירות': { c: 'var(--c-sales)', ic: '💰' },
  'מנויים': { c: 'var(--c-subs)', ic: '👥' },
  'תוכן': { c: 'var(--c-content)', ic: '🎬' },
  'ליווי': { c: 'var(--c-mentor)', ic: '🧭' },
  'כללי': { c: 'var(--c-settings)', ic: '📌' },
};

const TODAY_STYLE: Record<string, { c: string; ic: string }> = {
  'saved-failed_charge': { c: 'var(--loss)', ic: '💳' },
  'saved-cancel_request': { c: 'var(--loss)', ic: '🚪' },
  'saved-referral_reward': { c: 'var(--c-subs)', ic: '🎁' },
  'saved-retention_offer': { c: 'var(--lavender)', ic: '💰' },
  'saved-talk_first': { c: 'var(--loss)', ic: '🗣️' },
  'referral-leads': { c: 'var(--c-sales)', ic: '🤝' },
  'tenure-checkin': { c: 'var(--c-subs)', ic: '💬' },
  red: { c: 'var(--loss)', ic: '🔴' },
  abandoned: { c: 'var(--c-sales)', ic: '🛒' },
  'no-push': { c: 'var(--c-subs)', ic: '🔕' },
  drafts: { c: 'var(--c-mkt)', ic: '📝' },
  mentoring: { c: 'var(--c-mentor)', ic: '🧭' },
};

// לפי מה נמדד כל יעד - מוצג קטן בכרטיס
const GOAL_BASIS: Record<string, string> = {
  mrr: 'נכון לעכשיו',
  paying: 'נכון לעכשיו',
  reach: 'נכון לעכשיו',
  trials_month: 'מתחילת החודש, מול הקצב',
  leads_week: '7 ימים אחרונים',
  churn: '30 ימים אחרונים',
  cost_per_sub: '7 ימים אחרונים של הקמפיין',
  conversion: 'מי שעבר את החודש הראשון (מנובמבר)',
};

const STATUS: Record<Goal['status'], { c: string; ic: string; label: string }> = {
  green: { c: 'var(--profit)', ic: '✓', label: 'במסלול' },
  yellow: { c: 'var(--lavender)', ic: '!', label: 'קרוב' },
  red: { c: 'var(--loss)', ic: '✕', label: 'בסיכון' },
  none: { c: 'var(--text-tertiary)', ic: '·', label: 'אין עדיין נתון' },
};

const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];

function ils(n: number | null | undefined) {
  return n == null ? '-' : `₪${Math.round(n).toLocaleString('he-IL')}`;
}
function fmt(v: number | null, unit: string) {
  if (v == null) return '-';
  if (unit === '₪') return ils(v);
  if (unit === '%') return `${v}%`;
  return v.toLocaleString('he-IL');
}
function formatDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}`;
}
function todayIL() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
}
function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : null;
}
function trend(now: number, prev: number, goodWhenUp = true) {
  if (now === prev) return <span className="board-trend">= כמו בשבוע שעבר</span>;
  const up = now > prev;
  const good = up === goodWhenUp;
  return <span className={`board-trend ${good ? 'up' : 'down'}`}>{up ? '▲' : '▼'} מול {prev} בשבוע שעבר</span>;
}

async function authed(path: string, method: 'GET' | 'POST', body?: unknown) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${session?.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'שגיאה');
  return data;
}

export type DeptLink = { href: string; label: string; badge?: string };

export default function BoardView({
  board, error, onResolve, onReload, deptLinks,
}: {
  deptLinks?: Record<string, DeptLink[]>;
  board: BoardData | null;
  error: string;
  onResolve: (ids: number[]) => void;
  onReload?: () => void;
}) {
  const [taskStats, setTaskStats] = useState<TaskStats | null>(null);
  const [taskReload, setTaskReload] = useState(0);
  const [madeTask, setMadeTask] = useState<Set<string>>(new Set());
  const [drawer, setDrawer] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; undo?: () => void } | null>(null);

  // מגירה פתוחה: Esc סוגר
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(null); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [drawer]);

  // "מה מחכה היום" → משימה: יוצר משימה עם השמות והטלפונים, כדי לסמן וי כשמטפלים
  async function toTask(item: BoardData['today'][number], who?: { name: string; phone?: string | null; note?: string | null }) {
    const key = who ? `${item.key}:${who.name}` : item.key;
    const deptByKey: Record<string, string> = { 'tenure-checkin': 'מנויים', 'referral-leads': 'מכירות', red: 'מנויים', 'no-push': 'מנויים', abandoned: 'מכירות', drafts: 'שיווק', mentoring: 'ליווי', 'saved-failed_charge': 'מנויים', 'saved-cancel_request': 'מנויים' };
    const title = who ? `${item.title}: ${who.name}` : item.title;
    const note = who ? [who.phone, who.note].filter(Boolean).join(' · ') : item.people.map((p) => [p.name, p.phone].filter(Boolean).join(' ')).join(' · ');
    try {
      await authed('/api/admin/tasks', 'POST', { add: { title, note: note || null, dept: deptByKey[item.key] || 'כללי', due_date: todayIL(), source: 'board' } });
      setMadeTask((s) => new Set(s).add(key));
      setTaskReload((n) => n + 1);
    } catch { /* מוצג במשימות */ }
  }

  async function taskAction(t: TaskLite, action: 'done' | 'snooze' | 'delete') {
    const body = action === 'done' ? { done: t.id } : action === 'delete' ? { delete: t.id } : { update: { id: t.id, due_date: addDays(todayIL(), 1) } };
    await authed('/api/admin/tasks', 'POST', body).catch(() => {});
    const undoBody = action === 'done' ? { undo: t.id } : action === 'delete' ? { restore: t.id } : { update: { id: t.id, due_date: t.due_date } };
    setFlash({ text: action === 'done' ? `✓ בוצע: ${t.title}` : action === 'delete' ? `🗑 נמחקה: ${t.title}` : `⏭ נדחתה למחר: ${t.title}`, undo: async () => { await authed('/api/admin/tasks', 'POST', undoBody).catch(() => {}); setTaskReload((n) => n + 1); setFlash(null); } });
    setTaskReload((n) => n + 1);
  }

  if (error) return <p style={{ color: 'var(--loss)', textAlign: 'center', padding: '20px 0' }}>{error}</p>;
  if (!board) return <p style={{ color: 'var(--text-tertiary)', textAlign: 'center', padding: '20px 0' }}>טוענים את לוח הבקרה...</p>;

  const { kpis, today, review, goals = [], weeks = [], mrrSeries = [], forecast, service, churnInfo, marketing, team = [], teamGaps = {}, decisions = [], livesSoon = [] } = board;
  const goalsUnconfirmed = goals.some((g) => g.confirmed === false);
  const goal = (k: string) => goals.find((g) => g.key === k);
  const todayStr = todayIL();
  const now = new Date();
  const isFriday = now.toLocaleDateString('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }) === 'Fri';
  const hour = Number(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', hour: 'numeric', hour12: false }));
  const greet = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const dateLabel = now.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long' });
  const mrrGoal = goal('mrr')?.target ?? null;

  // ---------- משפט המצב ----------
  const left = churnInfo?.left ?? 0;
  const newPaying = churnInfo?.newPaying30 ?? 0;
  const net = newPaying - left;
  const trialsActive = kpis.paying.trialsActive;
  const keepN = forecast ? Math.round((trialsActive * forecast.convRateUsed) / 100) : 0;
  const verdictBad = net < 0;
  const verdictTitle = net < 0 ? `העסק מתכווץ: ${newPaying} משלמים חדשים, ${left} עזבו ב-30 יום.`
    : net === 0 ? `העסק יציב: ${newPaying} משלמים חדשים, ${left} עזבו ב-30 יום.`
    : `העסק צומח: ${newPaying} משלמים חדשים, רק ${left} עזבו ב-30 יום.`;
  const verdictSub = forecast && trialsActive > 0
    ? `${trialsActive} מנויי ₪1 עוברים לתשלום בקרוב. אם ${keepN} יישארו, ההכנסה תגיע ל-${ils(forecast.nextMonthExpected)}.`
    : forecast ? `צפי לחודש הבא: ${ils(forecast.nextMonthExpected)}.` : '';

  // ---------- היום שלך: רשימה אחת, מסודרת לפי כסף ----------
  type Row = { key: string; title: string; sub?: string | null; money?: number; c: string; task?: TaskLite; alert?: BoardData['today'][number]; openDrawer?: string };
  const moneyOf = (s: string | null | undefined) => { const m = (s || '').match(/₪\s?([\d,]+)/); return m ? Number(m[1].replace(/,/g, '')) : 0; };
  const rows: Row[] = [];
  for (const a of today.filter((t) => t.key.startsWith('saved-'))) {
    rows.push({ key: `a-${a.key}`, title: `${a.title}${a.people.length > 1 ? ` (${a.people.length})` : a.people[0] ? `: ${a.people[0].name}` : ''}`, sub: a.people[0]?.note || null, c: a.key === 'saved-email_optout' ? 'var(--text-tertiary)' : 'var(--loss)', alert: a, money: a.key === 'saved-email_optout' ? 0 : 400 * Math.max(1, a.people.length) });
  }
  const tasks = (taskStats?.all || []).slice().sort((x, y) => {
    const r = (t: TaskLite) => (t.urgent ? 0 : 10) + (!t.due_date ? 5 : t.due_date < todayStr ? 0 : t.due_date === todayStr ? 1 : t.due_date <= addDays(todayStr, 1) ? 2 : 4);
    return r(x) - r(y) || moneyOf(`${y.title} ${y.note}`) - moneyOf(`${x.title} ${x.note}`);
  });
  for (const t of tasks) {
    const late = t.due_date && t.due_date < todayStr;
    const when = !t.due_date ? '' : late ? `באיחור מ-${formatDate(t.due_date)}` : t.due_date === todayStr ? 'להיום' : `עד ${formatDate(t.due_date)}`;
    rows.push({ key: `t-${t.id}`, title: t.title, sub: [when, (t.note || '').replace(/^0\d{8,9}\s*·\s*/, '')].filter(Boolean).join(' · '), money: moneyOf(`${t.title} ${t.note}`), c: late || t.urgent ? 'var(--loss)' : DEPTS[t.dept || 'כללי']?.c || 'var(--lavender)', task: t });
  }
  const alertDrawer: Record<string, string> = { red: 'מנויים', 'no-push': 'מנויים', 'tenure-checkin': 'מנויים', abandoned: 'מכירות', 'referral-leads': 'מכירות', drafts: 'שיווק', mentoring: 'תוכן' };
  for (const a of today.filter((t) => !t.key.startsWith('saved-'))) {
    rows.push({ key: `a-${a.key}`, title: `${a.title}${a.people.length ? ` (${a.people.length})` : ''}`, sub: a.people.slice(0, 3).map((p) => p.name).join(', '), money: a.key === 'tenure-checkin' ? 400 * a.people.length : 0, c: (TODAY_STYLE[a.key] || { c: 'var(--lavender)' }).c, alert: a, openDrawer: alertDrawer[a.key] });
  }
  const homeRows = rows.slice(0, 6);
  const moreRows = rows.length - homeRows.length;

  // ---------- מסע הלקוח ----------
  const realLeads = kpis.leads.now - (kpis.leads.pushOnly || 0);
  const leadToTrial = pct(kpis.trials.now, kpis.leads.now);
  const conv = pct(kpis.trialConversion.continued, kpis.trialConversion.eligible);
  const tenure = churnInfo?.tenure || [0, 0, 0, 0, 0];
  const tenureLabels = ['בחודש הראשון', 'בחודש 2-3', 'בחודשים 4-6', 'בחודשים 7-12', 'אחרי שנה'];
  const worst = tenure.indexOf(Math.max(...tenure));
  const leakText = left === 0 ? 'אין עזיבות ב-30 יום. 🎉'
    : `${tenure[worst]} מתוך ${left} שעזבו נפלו ${tenureLabels[worst]} למנוי. ${net < 0 ? 'יותר לידים לא יעזרו עד שהחור נסגר.' : ''}`;

  const statusColor = (s?: Goal['status']) => s === 'green' ? 'var(--profit)' : s === 'yellow' ? 'var(--lavender)' : s === 'red' ? 'var(--loss)' : 'var(--text-tertiary)';
  const worstOf = (...keys: string[]) => {
    const order = { red: 3, yellow: 2, green: 1, none: 0 } as const;
    return keys.map((k) => goal(k)?.status || 'none').sort((a, b) => order[b] - order[a])[0] as Goal['status'];
  };
  const teamProblems = team.filter((t) => t.state === 'late' || t.state === 'error').length;
  const teamOk = team.filter((t) => t.kind !== 'auto' && t.state === 'ok').length;
  const teamAgents = team.filter((t) => t.kind !== 'auto').length;
  const activeDecisions = decisions.filter((d) => d.status !== 'dropped').length;
  const doingDecisions = decisions.filter((d) => d.status === 'doing').length;
  const L = deptLinks || {};

  const tiles: { key: string; ic: string; title: string; c: string; status: Goal['status'] | 'team'; lines: React.ReactNode[] }[] = [
    { key: 'שיווק', ic: '📣', title: 'שיווק', c: 'var(--c-mkt)', status: worstOf('cost_per_sub'), lines: [
      <>קמפיין <b>{ils(marketing?.costPerSub)}</b> למנוי · יעד {ils(goal('cost_per_sub')?.target)}</>,
      <>{marketing?.followers != null ? <><b>{marketing.followers.toLocaleString('he-IL')}</b> עוקבים{marketing.followers7 ? ` · ${marketing.followers7 > 0 ? '+' : ''}${marketing.followers7} בשבוע` : ''}</> : 'אין עדיין דוח'}</>] },
    { key: 'מכירות', ic: '💰', title: 'מכירות', c: 'var(--c-sales)', status: worstOf('leads_week', 'trials_month'), lines: [
      <>לידים <b>{kpis.leads.now}</b> · יעד {goal('leads_week')?.target ?? '-'}</>,
      <>₪1 החודש <b>{goal('trials_month')?.current ?? 0}</b> · יעד {goal('trials_month')?.target ?? '-'}</>] },
    { key: 'מנויים', ic: '👥', title: 'מנויים ושימור', c: 'var(--c-subs)', status: worstOf('churn', 'reach'), lines: [
      <>עזיבה <b style={{ color: statusColor(goal('churn')?.status) }}>{churnInfo?.pct ?? 0}%</b> · יעד {goal('churn')?.target ?? 6}%</>,
      <>{service?.red ?? 0} באדום · {service?.reachPct ?? '-'}% מקבלים התראות</>] },
    { key: 'תוכן', ic: '🎬', title: 'תוכן וליווי', c: 'var(--c-content)', status: (service?.mentoringPending || 0) > 0 ? 'yellow' : 'green', lines: [
      <>{livesSoon.length ? <>לייב <b>{livesSoon[0].day} {livesSoon[0].time}</b></> : 'אין לייב ביומיים הקרובים'}</>,
      <>{service?.mentoringPending ? <><b>{service.mentoringPending}</b> תלמידים מחכים לך</> : 'ליווי: אין מה שמחכה'}</>] },
    { key: 'צוות', ic: '🤖', title: 'הצוות', c: 'var(--c-mentor)', status: teamProblems ? 'red' : 'green', lines: [
      <><b>{teamOk}/{teamAgents}</b> סוכנים רצו בזמן</>,
      <>{teamProblems ? <b style={{ color: 'var(--loss)' }}>{teamProblems} דורשים בדיקה</b> : 'אין תקלות'}</>] },
    { key: 'יעדים', ic: '🎯', title: 'יעדים והחלטות', c: 'var(--c-settings)', status: goalsUnconfirmed ? 'yellow' : 'green', lines: [
      <><b>{goals.filter((g) => g.status === 'green').length}/{goals.filter((g) => g.status !== 'none').length}</b> יעדים במסלול</>,
      <><b>{activeDecisions}</b> החלטות{doingDecisions ? ` · ${doingDecisions} בביצוע` : ''}</>] },
  ];

  const deptLinksBlock = (keys: string[]) => {
    const links = keys.flatMap((k) => L[k] || []);
    if (!links.length) return null;
    return (
      <div className="dr-links">
        {links.map((l) => <Link key={l.href} href={l.href}>{l.label}{l.badge ? <em>{l.badge}</em> : null}<span>←</span></Link>)}
      </div>
    );
  };
  const alertList = (keys: string[]) => {
    const items = today.filter((t) => keys.includes(t.key));
    if (!items.length) return <p className="board-empty">אין כרגע אנשים שמחכים לך כאן.</p>;
    return items.map((item) => (
      <div key={item.key} className="dr-alert" style={{ ['--c' as string]: (TODAY_STYLE[item.key] || { c: 'var(--lavender)' }).c }}>
        <div className="dr-alert-h"><span>{(TODAY_STYLE[item.key] || { ic: '•' }).ic} {item.title}</span>{item.boardItemIds?.length ? <button className="mini-btn" onClick={() => onResolve(item.boardItemIds!)}>✓ טופל</button> : null}</div>
        {item.people.map((p, i) => (
          <div key={i} className="board-person">
            <span>{p.name}</span>
            {p.phone && <a href={`tel:${p.phone}`} className="board-phone">{p.phone}</a>}
            {p.note && <span className="board-person-note">{p.note}</span>}
            <button className={`mini-btn ${madeTask.has(`${item.key}:${p.name}`) ? 'ok' : ''}`} disabled={madeTask.has(`${item.key}:${p.name}`)} onClick={() => toTask(item, p)}>{madeTask.has(`${item.key}:${p.name}`) ? '✓ במשימות' : '➕ משימה'}</button>
          </div>
        ))}
      </div>
    ));
  };

  const drawerTitle: Record<string, string> = { 'שיווק': '📣 שיווק', 'מכירות': '💰 מכירות', 'מנויים': '👥 מנויים ושימור', 'תוכן': '🎬 תוכן וליווי', 'צוות': '🤖 הצוות שלך', 'יעדים': '🎯 יעדים והחלטות', 'משימות': '✅ כל המשימות', 'סקירה': '☕ הסקירה היומית' };

  return (
    <div className="board2">
      {/* 1. מה המצב - במשפט אחד */}
      <div className="b2-top">
        <div className="b2-hello">
          <div className="d">{dateLabel}</div>
          <div className="h">{greet} שירן</div>
        </div>
        <button className={`b2-verdict ${verdictBad ? 'bad' : net === 0 ? 'mid' : 'good'}`} onClick={() => setDrawer('סקירה')} title="הסקירה היומית המלאה">
          <span className="dot" />
          <span className="txt"><b>{verdictTitle}</b><span>{verdictSub}</span></span>
          <span className="more">הסקירה ←</span>
        </button>
      </div>

      {/* 2. ארבעה מספרים */}
      <div className="b2-kpis">
        <div className="b2-kpi">
          <div className="lbl">הכנסה חודשית {mrrSeries.length > 1 && (() => { const f = mrrSeries[0].amount, l = kpis.paying.revenueNow ?? mrrSeries[mrrSeries.length - 1].amount; const ch = f ? Math.round(((l - f) / f) * 100) : 0; return <em className={ch < 0 ? 'bad' : 'ok'}>{ch < 0 ? '▼' : '▲'} {Math.abs(ch)}% מ{MONTHS_FULL[Number(mrrSeries[0].m.slice(5, 7)) - 1]}</em>; })()}</div>
          <div className="v">{ils(kpis.paying.revenueNow)}</div>
          <div className="sub">יעד {ils(mrrGoal)}</div>
          <Spark values={mrrSeries.map((s) => s.amount)} bad={(kpis.paying.revenueNow ?? 0) < (mrrSeries[0]?.amount ?? 0)} />
        </div>
        <div className="b2-kpi">
          <div className="lbl">משלמים ₪400 {goal('paying') && <em className={goal('paying')!.status === 'green' ? 'ok' : 'warn'}>{Math.round((kpis.paying.now / goal('paying')!.target) * 100)}% מהיעד</em>}</div>
          <div className="v">{kpis.paying.now}</div>
          <div className="sub">+{trialsActive} בחודש ₪1 · יעד {goal('paying')?.target ?? '-'}</div>
          <div className="b2-bar"><b style={{ width: `${Math.min(100, (kpis.paying.now / (goal('paying')?.target || 50)) * 100)}%`, background: 'var(--lavender)' }} /></div>
        </div>
        <div className="b2-kpi">
          <div className="lbl">צמיחה נטו · 30 יום <em className={net < 0 ? 'bad' : 'ok'}>{net < 0 ? 'מתכווץ' : net === 0 ? 'יציב' : 'צומח'}</em></div>
          <div className="v" style={{ color: net < 0 ? 'var(--loss)' : 'var(--profit)' }}><span dir="ltr">{net > 0 ? `+${net}` : net < 0 ? `−${Math.abs(net)}` : '0'}</span></div>
          <div className="sub">{newPaying} משלמים חדשים · {left} עזבו</div>
          <div className="b2-inout"><i style={{ height: `${Math.max(4, (newPaying / Math.max(newPaying, left, 1)) * 38)}px`, background: 'var(--profit)' }} /><i style={{ height: `${Math.max(4, (left / Math.max(newPaying, left, 1)) * 38)}px`, background: 'var(--loss)' }} /></div>
        </div>
        <div className="b2-kpi">
          <div className="lbl">צפי לחודש הבא <em className="warn">תלוי ב-₪1</em></div>
          <div className="v" style={{ color: 'var(--lavender)' }}>{ils(forecast?.nextMonthExpected)}</div>
          <div className="sub">בין {ils(forecast?.nextMonthLow)} ל-{ils(forecast?.nextMonthHigh)}</div>
          {forecast && <div className="b2-bar"><b style={{ width: `${((forecast.nextMonthExpected - forecast.nextMonthLow) / Math.max(1, forecast.nextMonthHigh - forecast.nextMonthLow)) * 100}%`, background: 'linear-gradient(270deg, var(--lavender), rgba(255,182,72,0.35))' }} /></div>}
        </div>
      </div>

      {/* 3. מסע הלקוח + היום שלך */}
      <div className="b2-mid">
        <section className="b2-card b2-journey">
          <h3>מסע הלקוח · איפה הכסף נכנס ואיפה הוא דולף <small>לידים ו-₪1: 7 ימים · עזיבה: 30 יום</small></h3>
          <div className="jr">
            <button className="st" onClick={() => setDrawer('מכירות')} style={{ ['--sc' as string]: statusColor(goal('leads_week')?.status) }}>
              <span className="t">מתעניינים השבוע</span><b>{kpis.leads.now}</b>
              <span className="g">{kpis.leads.pushOnly ? `${realLeads} אמיתיים · ${kpis.leads.pushOnly} רק התראות` : trendText(kpis.leads.now, kpis.leads.prev)}</span>
            </button>
            <div className="ar"><b style={{ color: 'var(--profit)' }}>{leadToTrial != null ? `${leadToTrial}%` : '-'}</b><i /></div>
            <button className="st" onClick={() => setDrawer('מכירות')} style={{ ['--sc' as string]: statusColor(goal('trials_month')?.status) }}>
              <span className="t">הצטרפו ב-₪1</span><b>{kpis.trials.now}</b>
              <span className="g">{goal('trials_month')?.status === 'green' ? 'בקצב היעד' : `החודש ${goal('trials_month')?.current ?? 0} מתוך ${goal('trials_month')?.target ?? '-'}`}</span>
            </button>
            <div className="ar"><b style={{ color: conv != null ? 'var(--profit)' : 'var(--text-tertiary)' }}>{conv != null ? `${conv}%` : '?'}</b><i /></div>
            <div className="st-wrap">
              <button className="st main" onClick={() => setDrawer('מנויים')} style={{ ['--sc' as string]: 'var(--lavender)' }}>
                <span className="t">משלמים ₪400</span><b>{kpis.paying.now}</b>
                <span className="g">{trialsActive ? `+${trialsActive} יעברו לתשלום בקרוב` : `${ils(kpis.paying.revenueNow)} בחודש`}</span>
              </button>
              {left > 0 && (
                <button className="leak" onClick={() => setDrawer('מנויים')}>
                  <i style={{ height: `${Math.min(80, 24 + left * 5)}px` }} />
                  <b dir="ltr">−{left}</b><span>עזבו ב-30 יום</span>
                </button>
              )}
            </div>
          </div>
          <div className={`jr-call ${left > 0 && net < 0 ? 'bad' : 'ok'}`}>
            <b>{left > 0 && net < 0 ? '⚠ הנקודה החלשה: הדלי דולף.' : left > 0 ? 'שימי עין על העזיבה.' : 'אין דליפה.'}</b> {leakText}
          </div>
        </section>

        <section className="b2-card b2-today">
          <h3>היום שלך <small>{rows.length ? 'מסודר לפי כסף ודחיפות' : ''}</small></h3>
          {homeRows.length === 0 && <p className="board-empty">אין כלום שמחכה לך. הכול רץ 🎉</p>}
          {homeRows.map((r) => (
            <div key={r.key} className="tr" style={{ ['--c' as string]: r.c }}>
              {r.task ? (
                <button className="chk" title="בוצע" onClick={() => taskAction(r.task!, 'done')}>✓</button>
              ) : r.alert?.boardItemIds?.length ? (
                <button className="chk" title="טופל" onClick={() => onResolve(r.alert!.boardItemIds!)}>✓</button>
              ) : (
                <span className="chk ic">{(TODAY_STYLE[r.alert?.key || ''] || { ic: '•' }).ic}</span>
              )}
              <div className="body" onClick={() => r.openDrawer ? setDrawer(r.openDrawer) : r.task ? setDrawer('משימות') : undefined}>
                <b>{r.title}</b>{r.sub && <span>{r.sub}</span>}
              </div>
              {r.money ? <span className="money">{ils(r.money)}</span> : null}
              <div className="acts">
                {r.task ? (<>
                  <button title="לדחות למחר" onClick={() => taskAction(r.task!, 'snooze')}>⏰</button>
                  <button title="עריכה" onClick={() => setDrawer('משימות')}>✎</button>
                  <button title="מחיקה" className="del" onClick={() => taskAction(r.task!, 'delete')}>🗑</button>
                </>) : r.openDrawer ? (
                  <button title="פתיחה" onClick={() => setDrawer(r.openDrawer!)}>←</button>
                ) : r.alert ? (
                  <button title="להוסיף למשימות" onClick={() => toTask(r.alert!)}>➕</button>
                ) : null}
              </div>
            </div>
          ))}
          {flash && <div className="task-toast"><span>{flash.text}</span>{flash.undo && <button onClick={flash.undo}>ביטול</button>}</div>}
          <QuickAdd onAdded={() => setTaskReload((n) => n + 1)} />
          <div className="foot">
            <span>✓ {taskStats?.doneToday ?? 0} בוצעו היום</span>
            <button className="linkbtn" onClick={() => setDrawer('משימות')}>{moreRows > 0 ? `עוד ${moreRows} ←` : 'כל המשימות ←'}</button>
          </div>
        </section>
      </div>

      {/* 4. שלושה גרפים */}
      <div className="b2-charts">
        <section className="b2-card">
          <h3>הכנסה חודשית מול היעד <small>{mrrSeries.length ? `${MONTHS[Number(mrrSeries[0].m.slice(5, 7)) - 1]} – ${MONTHS[Number(mrrSeries[mrrSeries.length - 1].m.slice(5, 7)) - 1]}` : ''}</small></h3>
          <MrrChart series={mrrSeries} goal={mrrGoal} />
        </section>
        <section className="b2-card">
          <h3>נכנסו מול יצאו <small>30 ימים</small></h3>
          <HBars rows={[
            { label: 'הצטרפו (כולל ₪1)', v: churnInfo?.joined30 ?? 0, c: 'var(--profit)' },
            { label: 'משלמים חדשים', v: newPaying, c: 'rgba(61,220,132,0.55)' },
            { label: 'עזבו', v: left, c: 'var(--loss)' },
          ]} />
          {trialsActive > 0 && <p className="board-kpi-note" style={{ marginTop: 6 }}>{trialsActive} מנויי ₪1 מגיעים לחיוב הראשון ב-30 הימים הקרובים</p>}
        </section>
        <section className="b2-card">
          <h3>מאיפה מגיעים <small>לידים · 7 ימים</small></h3>
          <Donut items={kpis.leads.bySource.map((s, i) => ({ label: s.label, v: s.count, c: ['var(--c-mkt)', 'var(--c-sales)', 'var(--c-content)', 'var(--c-mentor)', 'var(--sky)'][i % 5] }))} />
        </section>
      </div>

      {/* 5. המחלקות - לחיצה פותחת מגירה */}
      <div className="b2-depts">
        {tiles.map((t) => (
          <button key={t.key} className="b2-dept" style={{ ['--c' as string]: t.c, ['--s' as string]: statusColor(t.status as Goal['status']) }} onClick={() => setDrawer(t.key)}>
            <span className="h">{t.ic} {t.title}<em /></span>
            {t.lines.map((l, i) => <span key={i} className="k">{l}</span>)}
            <span className="open">פתיחה ←</span>
          </button>
        ))}
      </div>

      {/* ---------- מגירה ---------- */}
      {drawer && typeof document !== 'undefined' && createPortal(
        <div className="board2-portal">
          <div className="b2-shade" onClick={() => setDrawer(null)} />
          <aside className="b2-drawer" role="dialog" aria-label={drawerTitle[drawer]}>
            <div className="dr-h"><h2>{drawerTitle[drawer]}</h2><button onClick={() => setDrawer(null)} aria-label="סגירה">✕</button></div>

            {drawer === 'סקירה' && (review ? (<>
              <p className="dr-lead">{review.headline}</p>
              {review.calendar && <ReviewBlock c="var(--sky)" title="📅 היום ביומן" text={review.calendar} />}
              {review.decision && <div className="board-decision"><span>🎯 החלטה אחת להיום</span><p>{review.decision}</p></div>}
              <div className="dr-stack">
                {review.numbers && <ReviewBlock c="var(--c-subs)" title="📊 אתמול במספרים" text={review.numbers} />}
                {review.agents_did && <ReviewBlock c="var(--c-mentor)" title="🤖 מה הצוות עשה לבד" text={review.agents_did} />}
                {review.social_ads && <ReviewBlock c="var(--c-mkt)" title="📣 סושיאל וקמפיין" text={review.social_ads} />}
                {(isFriday || review.weekly) && review.weekly && <ReviewBlock c="var(--c-sales)" title="📈 המגמה של השבוע" text={review.weekly} />}
              </div>
              <p className="board-kpi-note">נכתבה {formatDate(review.review_date)} · כל בוקר ב-07:41</p>
            </>) : <p className="board-empty">הסקירה הראשונה תופיע כאן מחר בבוקר.</p>)}

            {drawer === 'משימות' && <TasksPanel onStats={setTaskStats} reloadKey={taskReload} />}

            {drawer === 'שיווק' && marketing && (<>
              <div className="dr-grid2">
                <div className="mini2"><span>הוצאה על מודעות · 7 ימים</span><b>{ils(marketing.spend7)}</b><em>{marketing.adSubs7} מנויים מהמודעות</em></div>
                <div className="mini2"><span>עלות למנוי</span><b style={{ color: statusColor(goal('cost_per_sub')?.status) }}>{ils(marketing.costPerSub)}</b><em>יעד {ils(goal('cost_per_sub')?.target)}</em></div>
              </div>
              {marketing.daily.length > 0 && <MiniBars title="הוצאה יומית על מודעות" c="var(--c-mkt)" unit="₪" data={marketing.daily.map((d) => ({ label: formatDate(d.date), v: d.spend }))} />}
              <div className="stat-list">
                <Stat label="עוקבים" value={marketing.followers != null ? `${marketing.followers.toLocaleString('he-IL')}${marketing.followers7 ? ` (${marketing.followers7 > 0 ? '+' : ''}${marketing.followers7} בשבוע)` : ''}` : '-'} />
                <Stat label="השלימו תשלום אחרי לחיצה (7 ימים)" value={marketing.paymentCompletion7 != null ? `${marketing.paymentCompletion7}%` : '-'} />
              </div>
              {review?.social_ads && <ReviewBlock c="var(--c-mkt)" title="מהסקירה של הבוקר" text={review.social_ads} />}
              {alertList(['drafts'])}
              {deptLinksBlock(['שיווק'])}
            </>)}

            {drawer === 'מכירות' && (<>
              <div className="dr-grid2">
                <div className="mini2"><span>לידים השבוע</span><b>{kpis.leads.now}</b><em>{trendText(kpis.leads.now, kpis.leads.prev)}{kpis.leads.pushOnly ? ` · ${kpis.leads.pushOnly} רק התראות` : ''}</em></div>
                <div className="mini2"><span>הצטרפו ב-₪1 השבוע</span><b>{kpis.trials.now}</b><em>{trendText(kpis.trials.now, kpis.trials.prev)}</em></div>
              </div>
              {weeks.length > 0 && <div className="dr-grid2">
                <MiniBars title="לידים בשבוע" c="var(--c-mkt)" data={weeks.map((w) => ({ label: w.label, v: w.leads }))} />
                <MiniBars title="₪1 בשבוע" c="var(--c-sales)" data={weeks.map((w) => ({ label: w.label, v: w.trials }))} />
              </div>}
              <div className="dr-sec">אנשים שצריכים אותך</div>
              {alertList(['referral-leads', 'abandoned'])}
              {deptLinksBlock(['מכירות'])}
            </>)}

            {drawer === 'מנויים' && churnInfo && (<>
              <p className="dr-lead">{left > 0 ? <>ב-30 יום עזבו <b>{left}</b> ({churnInfo.pct}%). {leakText}</> : 'אין עזיבות ב-30 הימים האחרונים.'}</p>
              <div className="dr-grid2">
                <div className="mini2"><span>עזיבה · 30 יום</span><b style={{ color: statusColor(goal('churn')?.status) }}>{churnInfo.pct}%</b><em>יעד עד {goal('churn')?.target ?? 6}%</em></div>
                <div className="mini2"><span>חיוב ראשון אחרי ₪1 · 7 ימים</span><b style={{ color: 'var(--lavender)' }}>{churnInfo.trialsAtRisk7} · {ils(churnInfo.moneyAtRisk7)}</b><em>{forecast ? `${forecast.next7.filter((c) => c.trial && c.sentAt).length} קיבלו ממך הודעה` : ''}</em></div>
              </div>
              {left > 0 && <><div className="dr-sec">מתי עוזבים (ותק במנוי)</div><TenureBars values={tenure} /></>}
              {forecast && forecast.next7.some((c) => c.trial) && (<>
                <div className="dr-sec">חיוב ראשון של ₪400 השבוע</div>
                <ul className="fc-list">
                  {forecast.next7.filter((c) => c.trial).map((c, i) => (
                    <li key={i}><span className="d">{formatDate(c.date)}</span><span className="n">{c.name}</span>
                      {c.sentAt ? <span className="task-tag" style={{ ['--c' as string]: 'var(--profit)' }}>✓ שלחת {formatDate(c.sentAt)}</span> : <span className="task-tag late">עוד לא נשלח</span>}
                      <span className="a">{ils(c.amount)}</span></li>
                  ))}
                </ul>
                <p className="board-kpi-note">מסמנים במאנדיי בעמודה "שלחתי ווטסאפ" והבורד מתעדכן לבד.</p>
              </>)}
              <div className="dr-sec">אנשים שצריכים אותך</div>
              {alertList(['saved-failed_charge', 'saved-cancel_request', 'saved-retention_offer', 'saved-talk_first', 'saved-referral_reward', 'tenure-checkin', 'red', 'no-push'])}
              {service && <div className="stat-list" style={{ marginTop: 10 }}>
                <Stat label="מנויים שההתראות מגיעות אליהם" value={`${service.reachPct ?? '-'}% (${service.reachable}/${service.activeTotal})`} warn={(service.reachPct ?? 100) < (goal('reach')?.target ?? 90)} />
                <Stat label="התראות שנשלחו השבוע · הגיעו בפועל" value={`${service.notifications7} · ${service.deliveryPct ?? '-'}%`} />
                <Stat label="חבר מביא חבר: הצטרפו דרך לינק" value={service.referralsJoined ?? 0} />
                <Stat label="שיחות עם דור השבוע" value={service.dorChats7} />
              </div>}
              {churnInfo.names.length > 0 && <p className="board-kpi-note" style={{ marginTop: 8 }}>עזבו ב-30 יום: {churnInfo.names.join(', ')}</p>}
              {forecast && <div className="fc-calc" style={{ marginTop: 12 }}>
                <div><span>{kpis.paying.now} משלמים קבועים</span><b>{ils(forecast.payersMrr)}</b></div>
                <div><span>{forecast.trialsActive} בחודש ₪1 × ₪400 × {forecast.convRateUsed}%</span><b>+{ils(forecast.nextMonthExpected - forecast.payersMrr)}</b></div>
                <div className="range"><span>צפי לחודש הבא</span><b>{ils(forecast.nextMonthExpected)}</b></div>
              </div>}
              {deptLinksBlock(['מנויים'])}
            </>)}

            {drawer === 'תוכן' && (<>
              {livesSoon.length > 0 && <><div className="dr-sec">לייבים קרובים</div>{livesSoon.map((l, i) => <div key={i} className="board-person"><b>{l.day} {l.time}</b><span>{l.title}</span></div>)}</>}
              {alertList(['mentoring'])}
              <div className="dr-sec">תוכן למנויים</div>
              {deptLinksBlock(['תוכן'])}
              <div className="dr-sec">ליווי אישי</div>
              {deptLinksBlock(['ליווי'])}
            </>)}

            {drawer === 'צוות' && <TeamPanel team={team} gaps={teamGaps} />}

            {drawer === 'יעדים' && (<>
              {goalsUnconfirmed && (
                <div className="goal-banner">
                  <span>⚠️ את היעדים האלה הציע Claude. עברי, שני מה שצריך (✏️) ואשרי.</span>
                  <button className="add-btn" onClick={async () => { await authed('/api/admin/board', 'POST', { confirmGoals: true }).catch(() => {}); onReload?.(); }}>אישור</button>
                </div>
              )}
              <div className="goal-grid dr-goals">{goals.map((g) => <GoalCard key={g.key} g={g} onSaved={onReload} />)}</div>
              <div style={{ marginTop: 14 }}><DecisionsPanel decisions={decisions} onChanged={onReload} /></div>
              <div className="dr-sec">הגדרות</div>
              {deptLinksBlock(['כללי'])}
            </>)}
          </aside>
        </div>, document.body)}

      {/* המשימות נטענות תמיד (גם כשהמגירה סגורה) כדי שהרשימה בבית תהיה מעודכנת */}
      {drawer !== 'משימות' && <div hidden><TasksPanel onStats={setTaskStats} reloadKey={taskReload} /></div>}
    </div>
  );
}

// ===== רכיבים חדשים לבית =====
const MONTHS_FULL = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function trendText(now: number, prev: number) {
  if (now === prev) return 'כמו בשבוע שעבר';
  return `${now > prev ? '▲' : '▼'} מול ${prev} בשבוע שעבר`;
}

function Spark({ values, bad }: { values: number[]; bad: boolean }) {
  if (values.length < 2) return null;
  const W = 120, H = 40, max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 4 - ((v - min) / Math.max(1, max - min)) * (H - 8)}`);
  const c = bad ? 'var(--loss)' : 'var(--profit)';
  const last = pts[pts.length - 1].split(',');
  return (
    <svg className="spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} direction="ltr" aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={c} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill={c} />
    </svg>
  );
}

function HBars({ rows }: { rows: { label: string; v: number; c: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.label} className="hb"><span>{r.label}</span><i><b style={{ width: `${Math.max(2, (r.v / max) * 100)}%`, background: r.c }} /></i><em>{r.v}</em></div>
      ))}
    </div>
  );
}

function Donut({ items }: { items: { label: string; v: number; c: string }[] }) {
  const total = items.reduce((s, i) => s + i.v, 0);
  if (!total) return <p className="board-empty">אין לידים השבוע.</p>;
  let acc = 0;
  return (
    <div className="donut">
      <svg width="118" height="118" viewBox="0 0 42 42" aria-hidden>
        {items.map((it) => {
          const len = (it.v / total) * 100;
          const el = <circle key={it.label} cx="21" cy="21" r="15.9" fill="none" stroke={it.c} strokeWidth="6" strokeDasharray={`${Math.max(0, len - 1)} ${100 - Math.max(0, len - 1)}`} strokeDashoffset={25 - acc} />;
          acc += len;
          return el;
        })}
        <text x="21" y="23.5" textAnchor="middle" className="donut-n">{total}</text>
      </svg>
      <div className="donut-l">{items.map((it) => <div key={it.label}><i style={{ background: it.c }} />{it.label} <b>{it.v}</b></div>)}</div>
    </div>
  );
}

function TenureBars({ values }: { values: number[] }) {
  const labels = ['חודש 1', 'חודש 2-3', '4-6', '7-12', 'שנה+'];
  const max = Math.max(1, ...values);
  return (
    <div className="tenure">
      {values.map((v, i) => (
        <div key={i} className="tb"><em>{v}</em><i style={{ height: `${Math.max(4, (v / max) * 64)}px`, opacity: v === max ? 1 : 0.55 }} /><span>{labels[i]}</span></div>
      ))}
    </div>
  );
}

function QuickAdd({ onAdded }: { onAdded: () => void }) {
  const [t, setT] = useState('');
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!t.trim()) return;
    await authed('/api/admin/tasks', 'POST', { add: { title: t.trim(), dept: 'כללי', due_date: todayIL() } }).catch(() => {});
    setT(''); onAdded();
  }
  return <form className="qa" onSubmit={add}><input value={t} onChange={(e) => setT(e.target.value)} placeholder="+ משימה חדשה להיום (Enter)" /></form>;
}


// ===== רכיבים =====

function HealthRing({ value }: { value: number | null }) {
  const v = value ?? 0;
  const c = value == null ? 'var(--text-tertiary)' : v >= 75 ? 'var(--profit)' : v >= 50 ? 'var(--lavender)' : 'var(--loss)';
  const r = 34, circ = 2 * Math.PI * r;
  return (
    <div className="health-ring" title="ציון בריאות העסק - כמה מהיעדים במסלול">
      <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden>
        <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle cx="42" cy="42" r={r} fill="none" stroke={c} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={`${(v / 100) * circ} ${circ}`} transform="rotate(-90 42 42)" />
      </svg>
      <div className="health-val"><b style={{ color: c }}>{value ?? '-'}</b><span>בריאות</span></div>
    </div>
  );
}

function GoalCard({ g, onSaved }: { g: Goal; onSaved?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(g.target));
  const st = STATUS[g.status];
  const base = g.expected != null ? Math.max(g.expected, 1) : g.target;
  const ratio = g.current == null || !g.target ? 0 : g.direction === 'up' ? g.current / base : g.current <= 0 ? 1 : Math.min(1, g.target / g.current);
  const width = Math.max(g.current == null ? 0 : 4, Math.min(100, Math.round(ratio * 100)));

  async function save() {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return;
    await authed('/api/admin/board', 'POST', { goal: { key: g.key, target: n } }).catch(() => {});
    setEditing(false);
    onSaved?.();
  }

  return (
    <div className="goal" style={{ ['--c' as string]: st.c }}>
      <div className="goal-top">
        <span className="goal-label">{g.label}</span>
        <span className="goal-status"><i>{st.ic}</i>{st.label}</span>
      </div>
      <div className="goal-nums">
        <b>{fmt(g.current, g.unit)}</b>
        {editing ? (
          <span className="goal-edit">
            יעד <input type="number" value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} autoFocus />
            <button onClick={save}>שמירה</button>
          </span>
        ) : (
          <span className="goal-target" onClick={() => setEditing(true)} title="לשינוי היעד">
            {g.direction === 'down' ? 'יעד: עד ' : 'יעד: '}{fmt(g.target, g.unit)} ✏️
          </span>
        )}
      </div>
      <div className="board-meter goal-meter"><i style={{ width: `${width}%` }} /></div>
      <div className="goal-pace">⏱ {GOAL_BASIS[g.key] || ''}</div>
      {g.expected != null && <div className="goal-pace">בקצב: עד היום צריך {fmt(g.expected, g.unit)} מתוך {fmt(g.target, g.unit)}</div>}
      {g.confirmed === false && <div className="goal-pace">הצעה של Claude</div>}
    </div>
  );
}

function MrrChart({ series, goal }: { series: { m: string; amount: number; count: number }[]; goal: number | null }) {
  if (!series.length) return <p className="board-empty">אין עדיין היסטוריה</p>;
  const W = 600, H = 210, padT = 26, padB = 30, padX = 12;
  const max = Math.max(goal || 0, ...series.map((s) => s.amount)) * 1.12 || 1;
  const bw = (W - padX * 2) / series.length;
  const y = (v: number) => H - padB - (v / max) * (H - padT - padB);
  const last = series.length - 1;
  return (
    <svg className="chart" direction="ltr" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="הכנסה חודשית לפי חודש">
      <line x1={padX} x2={W - padX} y1={H - padB} y2={H - padB} stroke="var(--border-hairline-strong)" />
      {series.map((s, i) => {
        // סדר כרונולוגי משמאל לימין (כמו בכל גרף), החודש האחרון מימין
        const x = padX + i * bw + bw * 0.18;
        const w = bw * 0.64;
        const top = y(s.amount);
        const mi = Number(s.m.slice(5, 7)) - 1;
        return (
          <g key={s.m}>
            <title>{`${MONTHS[mi]} ${s.m.slice(0, 4)}: ${ils(s.amount)} · ${s.count} מנויים`}</title>
            <rect x={x} y={top} width={w} height={Math.max(0, H - padB - top)} rx="4"
              fill={i === last ? 'var(--teal)' : 'color-mix(in srgb, var(--teal) 45%, var(--bg-surface-raised))'} />
            <text x={x + w / 2} y={top - 7} textAnchor="middle" className="chart-val">{`₪${(s.amount / 1000).toFixed(1)}K`}</text>
            <text x={x + w / 2} y={H - 10} textAnchor="middle" className="chart-lbl">{MONTHS[mi]}</text>
          </g>
        );
      })}
      {goal ? (
        <g>
          <line x1={padX} x2={W - padX} y1={y(goal)} y2={y(goal)} stroke="var(--profit)" strokeDasharray="6 5" strokeWidth="1.5" />
          <text x={padX + 2} y={y(goal) - 6} textAnchor="start" className="chart-lbl" style={{ fill: 'var(--profit)' }}>{`יעד ${ils(goal)}`}</text>
        </g>
      ) : null}
    </svg>
  );
}

function MiniBars({ title, c, data, unit = '' }: { title: string; c: string; data: { label: string; v: number }[]; unit?: string }) {
  const W = 300, H = 92, padB = 18, padT = 14;
  const max = Math.max(1, ...data.map((d) => d.v));
  const bw = W / data.length;
  const total = data.reduce((s, d) => s + d.v, 0);
  const lastV = data[data.length - 1]?.v ?? 0;
  return (
    <div className="mini">
      <div className="mini-head"><span>{title}</span><b>{unit === '₪' ? ils(lastV) : lastV}</b></div>
      <svg className="chart" direction="ltr" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, סה"כ ${total}`}>
        {data.map((d, i) => {
          const h = (d.v / max) * (H - padB - padT);
          const x = i * bw + bw * 0.2;
          const isLast = i === data.length - 1;
          return (
            <g key={i}>
              <title>{`${d.label}: ${unit === '₪' ? ils(d.v) : d.v}`}</title>
              <rect x={x - bw * 0.1} y={0} width={bw} height={H} fill="transparent" />
              <rect x={x} y={H - padB - h} width={bw * 0.6} height={Math.max(h, d.v > 0 ? 2 : 0)} rx="3"
                fill={isLast ? c : `color-mix(in srgb, ${c} 45%, transparent)`} />
              {(i === 0 || isLast) && <text x={x + bw * 0.3} y={H - 4} textAnchor="middle" className="chart-lbl">{d.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Gauge({ label, value, goal, sub, down = false, max = 100 }: { label: string; value: number | null; goal: number; sub?: string; down?: boolean; max?: number }) {
  const ok = value == null ? null : down ? value <= goal : value >= goal;
  const near = value == null ? null : down ? value <= goal * 1.5 : value >= goal * 0.75;
  const c = ok == null ? 'var(--text-tertiary)' : ok ? 'var(--profit)' : near ? 'var(--lavender)' : 'var(--loss)';
  const w = value == null ? 0 : Math.min(100, (value / max) * 100);
  const t = Math.min(100, (goal / max) * 100);
  return (
    <div className="gauge" style={{ ['--c' as string]: c }}>
      <div className="gauge-top"><span>{label}</span><b>{value == null ? '-' : `${value}%`}</b></div>
      <div className="board-meter"><i style={{ width: `${w}%` }} /><b style={{ right: `${t}%` }} /></div>
      <div className="board-kpi-note">{sub}{sub ? ' · ' : ''}יעד {down ? 'עד ' : ''}{goal}%</div>
    </div>
  );
}

function Stat({ label, value, bad, warn }: { label: string; value: number | string; bad?: boolean; warn?: boolean }) {
  return (
    <div className={`stat ${bad ? 'bad' : warn ? 'warn' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function ReviewBlock({ c, title, text }: { c: string; title: string; text: string }) {
  return (
    <div className="board-review-block" style={{ ['--c' as string]: c }}>
      <span>{title}</span>
      <p>{text}</p>
    </div>
  );
}

// ===== הצוות: כל סוכן (משימה מתוזמנת), מתי רץ לאחרונה והאם הכול תקין =====
const TEAM_STATE: Record<TeamMember['state'], { c: string; label: string }> = {
  ok: { c: 'var(--profit)', label: 'עובד' },
  warn: { c: 'var(--lavender)', label: 'עם הערה' },
  error: { c: 'var(--loss)', label: 'נכשל' },
  late: { c: 'var(--loss)', label: 'לא רץ בזמן' },
  none: { c: 'var(--text-tertiary)', label: 'עוד לא דיווח' },
  auto: { c: 'var(--sky)', label: 'רץ באתר' },
};

function ago(iso: string) {
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000;
  if (h < 1) return 'לפני פחות משעה';
  if (h < 24) return `לפני ${Math.round(h)} שעות`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

function TeamPanel({ team, gaps }: { team: TeamMember[]; gaps: Record<string, string[]> }) {
  const problems = team.filter((t) => t.state === 'late' || t.state === 'error').length;
  const order = ['שיווק', 'מכירות', 'מנויים', 'תוכן', 'ליווי', 'כללי'];
  const deptName: Record<string, string> = { 'שיווק': 'שיווק', 'מכירות': 'מכירות', 'מנויים': 'מנויים ושימור', 'תוכן': 'תוכן למנויים', 'ליווי': 'ליווי אישי', 'כללי': 'ניהול' };
  return (
    <section className="board-panel dept-panel" style={{ ['--c' as string]: 'var(--c-mentor)' }}>
      <div className="board-card-head">
        <h2><span className="ic">🤖</span>הצוות שלך - לפי מחלקות</h2>
        <span className={`board-chip ${problems ? 'red' : 'green'}`}>{problems ? `${problems} דורשים בדיקה` : 'כולם עובדים'}</span>
      </div>
      <div className="team-depts">
        {order.map((d) => {
          const members = team.filter((m) => (m.dept || 'כללי') === d);
          const g = gaps[d] || [];
          const dd = DEPTS[d] || DEPTS['כללי'];
          return (
            <div key={d} className="team-dept" style={{ ['--dc' as string]: dd.c }}>
              <div className="team-dept-h"><span>{dd.ic} {deptName[d]}</span><em>{members.length ? `${members.length} ${members.length === 1 ? 'עובד' : 'עובדים'}` : 'אין צוות'}</em></div>
              {members.length > 0 && (
                <ul className="team-list">
                  {members.map((m) => {
                    const st = TEAM_STATE[m.state];
                    return (
                      <li key={m.key} style={{ ['--c' as string]: st.c }}>
                        <span className="ic">{m.ic}</span>
                        <div className="body">
                          <div className="top"><b>{m.name}</b><span className="st"><i />{st.label}</span></div>
                          <div className="meta">{m.kind === 'auto' ? 'אוטומציה באתר · ' : ''}{m.schedule}{m.lastAt && m.kind !== 'auto' ? ` · רץ ${ago(m.lastAt)}` : ''}{m.runs7 ? ` · ${m.runs7} ריצות בשבוע` : ''}</div>
                          {m.summary && <div className="sum">{m.needsShiran ? '👋 ' : ''}{m.summary}</div>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {g.map((x, i) => <div key={i} className="team-gap">{x.startsWith('אין סוכן') ? '○ ' : '⚠️ חסר: '}{x}</div>)}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ===== יומן החלטות: מקום אחד לכל מה שהוחלט =====
const DEC_STATUS: Record<string, { label: string; c: string }> = {
  active: { label: 'בתוקף', c: 'var(--profit)' },
  doing: { label: 'בביצוע', c: 'var(--lavender)' },
  dropped: { label: 'בוטלה', c: 'var(--text-tertiary)' },
};

function DecisionsPanel({ decisions, onChanged }: { decisions: Decision[]; onChanged?: () => void }) {
  const [list, setList] = useState(decisions);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [area, setArea] = useState('כללי');
  const [editId, setEditId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDetail, setEditDetail] = useState('');
  useEffect(() => setList(decisions), [decisions]);

  async function save(body: unknown) {
    await authed('/api/admin/decisions', 'POST', body).catch(() => {});
    onChanged?.();
  }
  async function setStatus(d: Decision, status: string) {
    setList((l) => l.map((x) => (x.id === d.id ? { ...x, status } : x)));
    await save({ update: { id: d.id, status } });
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const t = title.trim();
    setList((l) => [{ id: -Date.now(), decided_on: todayIL(), title: t, detail: detail || null, area, status: 'active', source: 'manual' }, ...l]);
    setTitle(''); setDetail(''); setAdding(false);
    await save({ add: { title: t, detail: detail || null, area } });
  }
  async function saveEdit(d: Decision) {
    setList((l) => l.map((x) => (x.id === d.id ? { ...x, title: editTitle, detail: editDetail || null } : x)));
    setEditId(null);
    await save({ update: { id: d.id, title: editTitle, detail: editDetail } });
  }

  const shown = list.filter((d) => filter === 'all' || d.status !== 'dropped');
  return (
    <section className="board-panel dept-panel" style={{ ['--c' as string]: 'var(--lavender)' }}>
      <div className="board-card-head">
        <h2><span className="ic">📜</span>יומן החלטות</h2>
        <div className="fchips" style={{ margin: 0 }}>
          <button className={`fchip ${filter === 'open' ? 'on' : ''}`} onClick={() => setFilter('open')}>בתוקף</button>
          <button className={`fchip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>הכול</button>
          <button className="fchip" onClick={() => setAdding((v) => !v)}>{adding ? 'סגירה' : '➕ החלטה'}</button>
        </div>
      </div>
      {adding && (
        <form className="task-add dec-add" onSubmit={add}>
          <input type="text" placeholder="מה הוחלט?" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          <textarea placeholder="פרטים (לא חובה)" value={detail} onChange={(e) => setDetail(e.target.value)} rows={2} />
          <div className="task-add-row">
            <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="תחום">
              {Object.keys(DEPTS).map((k) => <option key={k} value={k}>{DEPTS[k].ic} {k}</option>)}
            </select>
            <button type="submit" className="add-btn" disabled={!title.trim()}>שמירה</button>
          </div>
        </form>
      )}
      <ul className="dec-list">
        {shown.map((d) => {
          const st = DEC_STATUS[d.status] || DEC_STATUS.active;
          return (
            <li key={d.id} className={d.status === 'dropped' ? 'dropped' : ''} style={{ ['--c' as string]: DEPTS[d.area || 'כללי']?.c }}>
              {editId === d.id ? (
                <div className="task-editor">
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} autoFocus aria-label="החלטה" />
                  <textarea value={editDetail} onChange={(e) => setEditDetail(e.target.value)} rows={2} aria-label="פרטים" />
                  <div className="task-add-row">
                    <button className="linkbtn" onClick={() => setEditId(null)}>ביטול</button>
                    <button className="add-btn" onClick={() => saveEdit(d)}>שמירה</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="dec-top">
                    <span className="d">{formatDate(d.decided_on)}</span>
                    <b onClick={() => { setEditId(d.id); setEditTitle(d.title); setEditDetail(d.detail || ''); }} title="לחיצה לעריכה">{d.title}</b>
                  </div>
                  {d.detail && <div className="task-note">{d.detail}</div>}
                  <div className="dec-actions">
                    <span className="task-tag">{DEPTS[d.area || 'כללי']?.ic} {d.area || 'כללי'}</span>
                    <select className="dec-status" value={d.status} onChange={(e) => setStatus(d, e.target.value)} style={{ color: st.c }} aria-label="סטטוס">
                      {Object.entries(DEC_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                </>
              )}
            </li>
          );
        })}
        {shown.length === 0 && <li className="board-empty">עוד אין החלטות.</li>}
      </ul>
    </section>
  );
}

// ===== המשימות שלי =====
// מסמנים וי → המשימה יורדת לרשימת "בוצעו". כל פעולה (וי, מחיקה) ניתנת לביטול מהשורה הירוקה.
// בכל משימה: ⭐ דחוף · ⏭ דחייה למחר · ✏️ עריכה · 🗑 מחיקה. לחיצה על הכותרת = עריכה.
type FullTask = Task & { urgent: boolean; done_at?: string | null };
type Filter = 'all' | 'late' | 'today' | 'urgent' | string;

function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

type TaskLite = { id: number; title: string; note: string | null; due_date: string | null; dept: string | null; urgent?: boolean };
type TaskStats = { open: number; overdue: number; doneToday?: number; focus: TaskLite[]; all: TaskLite[] };
function TasksPanel({ onStats, reloadKey }: { onStats: (s: TaskStats) => void; reloadKey: number }) {
  const [tasks, setTasks] = useState<FullTask[] | null>(null);
  const [done, setDone] = useState<FullTask[]>([]);
  const [doneToday, setDoneToday] = useState(0);
  const [doneWeek, setDoneWeek] = useState(0);
  const [leaving, setLeaving] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [editId, setEditId] = useState<number | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [err, setErr] = useState('');
  // טופס הוספה
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [dept, setDept] = useState('כללי');
  const [due, setDue] = useState('');
  const [urgent, setUrgent] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneTodayRef = useRef(0);
  const today = todayIL();

  function report(list: FullTask[]) {
    // פוקוס: דחוף + באיחור + להיום, לפי הסדר הזה
    const rank = (t: FullTask) => (t.urgent ? 0 : 3) + (t.due_date && t.due_date < today ? 0 : t.due_date === today ? 1 : 2);
    const focus = list.filter((t) => t.urgent || (t.due_date && t.due_date <= today)).sort((a, b) => rank(a) - rank(b) || (a.due_date || '').localeCompare(b.due_date || ''));
    onStats({ open: list.length, overdue: list.filter((t) => t.due_date && t.due_date < today).length, focus, all: list, doneToday: doneTodayRef.current });
  }

  function flash(text: string, undo?: () => void) {
    setToast({ text, undo });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 7000);
  }

  async function load() {
    try {
      const data = await authed('/api/admin/tasks', 'GET');
      setTasks(data.tasks);
      setDone(data.done || []);
      setDoneToday(data.doneToday);
      doneTodayRef.current = data.doneToday ?? 0;
      setDoneWeek(data.doneWeek ?? 0);
      report(data.tasks);
      setErr('');
    } catch {
      setErr('לא הצלחנו לטעון את המשימות');
      setTasks((t) => t ?? []);
    }
  }

  useEffect(() => { load(); }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(body: unknown, errText = 'הפעולה לא נשמרה') {
    try { await authed('/api/admin/tasks', 'POST', body); return true; } catch { setErr(errText); return false; }
  }

  // יציאה מונפשת מהרשימה, ואז טעינה מחדש
  function leave(id: number) {
    setLeaving((s) => new Set(s).add(id));
    setTimeout(() => {
      setTasks((list) => { const next = (list || []).filter((x) => x.id !== id); report(next); return next; });
      setLeaving((s) => { const n = new Set(s); n.delete(id); return n; });
      load();
    }, 380);
  }

  async function complete(t: FullTask) {
    leave(t.id);
    flash(`✓ בוצע: ${t.title}`, async () => { await act({ undo: t.id }); load(); });
    await act({ done: t.id }, 'הסימון לא נשמר');
  }

  async function remove(t: FullTask) {
    leave(t.id);
    flash(`🗑 נמחקה: ${t.title}`, async () => { await act({ restore: t.id }); load(); });
    await act({ delete: t.id }, 'המחיקה לא נשמרה');
  }

  async function patch(t: FullTask, fields: Partial<FullTask>, msg?: string) {
    setTasks((list) => (list || []).map((x) => (x.id === t.id ? { ...x, ...fields } : x)));
    const prev: Partial<FullTask> = {};
    for (const k of Object.keys(fields) as (keyof FullTask)[]) (prev as Record<string, unknown>)[k] = t[k];
    if (await act({ update: { id: t.id, ...fields } })) {
      if (msg) flash(msg, async () => { await act({ update: { id: t.id, ...prev } }); load(); });
      load();
    }
  }

  async function reopen(t: FullTask) {
    await act({ undo: t.id });
    flash(`↩ חזרה לפתוחות: ${t.title}`);
    load();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (await act({ add: { title, note: note || null, dept, due_date: due || null, urgent } }, 'המשימה לא נשמרה')) {
      setTitle(''); setNote(''); setDue(''); setUrgent(false); setShowNote(false);
      flash('➕ המשימה נוספה');
      load();
    }
  }

  const list = tasks || [];
  const overdue = list.filter((t) => t.due_date && t.due_date < today).length;
  const dueToday = list.filter((t) => t.due_date === today).length;
  const urgentCount = list.filter((t) => t.urgent).length;
  const total = list.length + doneToday;
  const progress = total > 0 ? Math.round((doneToday / total) * 100) : 0;
  const deptsInUse = Array.from(new Set(list.map((t) => t.dept || 'כללי')));

  const shown = list.filter((t) =>
    filter === 'all' ? true :
    filter === 'late' ? !!t.due_date && t.due_date < today :
    filter === 'today' ? t.due_date === today || (!!t.due_date && t.due_date < today) :
    filter === 'urgent' ? t.urgent :
    (t.dept || 'כללי') === filter);

  const chip = (key: Filter, label: string, n?: number) => (
    <button key={key} className={`fchip ${filter === key ? 'on' : ''}`} onClick={() => setFilter(key)}>
      {label}{n != null && n > 0 ? <i>{n}</i> : null}
    </button>
  );

  return (
    <section className="board-panel board-tasks">
      <div className="board-card-head">
        <h2><span className="ic" style={{ background: 'rgba(255,45,120,0.18)' }}>✅</span>המשימות שלי</h2>
        <span className="board-sub">{doneToday} בוצעו היום</span>
      </div>

      <div className="task-stats">
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}><b>{list.length}</b><span>פתוחות</span></button>
        <button className={`${overdue ? 'bad' : ''} ${filter === 'late' ? 'on' : ''}`} onClick={() => setFilter('late')}><b>{overdue}</b><span>באיחור</span></button>
        <button className={`${dueToday ? 'warn' : ''} ${filter === 'today' ? 'on' : ''}`} onClick={() => setFilter('today')}><b>{dueToday}</b><span>להיום</span></button>
        <button className={`good ${showDone ? 'on' : ''}`} onClick={() => setShowDone((v) => !v)}><b>{doneWeek}</b><span>בוצעו השבוע</span></button>
      </div>

      <div className="task-progress">
        <div className="board-meter"><i style={{ width: `${progress}%` }} /></div>
        <span>{progress}% מהיום</span>
      </div>

      <div className="fchips">
        {chip('all', 'הכול')}
        {chip('today', 'היום + באיחור', dueToday + overdue)}
        {chip('urgent', '⭐ דחוף', urgentCount)}
        {deptsInUse.map((d) => chip(d, `${DEPTS[d]?.ic || '•'} ${d}`))}
      </div>

      {err && <p style={{ color: 'var(--loss)', fontSize: 12.5, marginBottom: 8 }}>{err} <button className="linkbtn" onClick={() => { setErr(''); load(); }}>לנסות שוב</button></p>}

      {tasks == null ? (
        <p className="board-empty">טוענים משימות...</p>
      ) : shown.length === 0 ? (
        <p className="board-empty">{list.length === 0 ? 'אין משימות פתוחות. הכול בוצע 🎉' : 'אין משימות בסינון הזה.'}</p>
      ) : (
        <ul className="task-list">
          {shown.map((t) => {
            const d = DEPTS[t.dept || 'כללי'] || DEPTS['כללי'];
            const when = !t.due_date ? null : t.due_date < today ? 'late' : t.due_date === today ? 'today' : 'later';
            if (editId === t.id) return <TaskEditor key={t.id} t={t} onCancel={() => setEditId(null)} onSave={async (f) => { setEditId(null); await patch(t, f, '✏️ המשימה עודכנה'); }} />;
            return (
              <li key={t.id} className={`task ${leaving.has(t.id) ? 'done' : ''} ${t.urgent ? 'urgent' : ''}`} style={{ ['--c' as string]: d.c }}>
                <button className="task-check" onClick={() => complete(t)} aria-label="סימון כבוצע" title="סימון כבוצע">✓</button>
                <div className="task-body" onClick={() => setEditId(t.id)} title="לחיצה לעריכה">
                  <div className="task-title">{t.urgent && <span className="star">⭐</span>}{t.title}</div>
                  {t.note && <div className="task-note">{t.note}</div>}
                  <div className="task-tags">
                    <span className="task-tag">{d.ic} {t.dept || 'כללי'}</span>
                    {when === 'late' && <span className="task-tag late">באיחור · {formatDate(t.due_date!)}</span>}
                    {when === 'today' && <span className="task-tag today">להיום</span>}
                    {when === 'later' && <span className="task-tag later">עד {formatDate(t.due_date!)}</span>}
                    {t.source === 'claude' && <span className="task-tag later">🤖 נוסף ע״י Claude</span>}
                    {t.source === 'board' && <span className="task-tag later">🔔 מהבורד</span>}
                  </div>
                </div>
                <div className="task-actions">
                  <button title={t.urgent ? 'להוריד דחוף' : 'לסמן כדחוף'} className={t.urgent ? 'on' : ''} onClick={() => patch(t, { urgent: !t.urgent })}>⭐</button>
                  <button title="לדחות למחר" onClick={() => patch(t, { due_date: addDays(today, 1) }, `⏭ נדחתה למחר: ${t.title}`)}>⏭</button>
                  <button title="עריכה" onClick={() => setEditId(t.id)}>✏️</button>
                  <button title="מחיקה" className="del" onClick={() => remove(t)}>🗑</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {toast && (
        <div className="task-toast">
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { const u = toast.undo!; setToast(null); u(); }}>ביטול</button>}
        </div>
      )}

      <form className="task-add" onSubmit={add}>
        <input type="text" placeholder="➕ משימה חדשה... (Enter להוספה)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="task-add-row">
          <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="מחלקה">
            {Object.keys(DEPTS).map((k) => <option key={k} value={k}>{DEPTS[k].ic} {k}</option>)}
          </select>
          <div className="quick-dates">
            <button type="button" className={due === today ? 'on' : ''} onClick={() => setDue(due === today ? '' : today)}>היום</button>
            <button type="button" className={due === addDays(today, 1) ? 'on' : ''} onClick={() => setDue(due === addDays(today, 1) ? '' : addDays(today, 1))}>מחר</button>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="תאריך יעד" />
          </div>
          <button type="button" className={`star-btn ${urgent ? 'on' : ''}`} onClick={() => setUrgent((u) => !u)} title="דחוף">⭐</button>
          <button type="button" className="linkbtn" onClick={() => setShowNote((v) => !v)}>{showNote ? 'בלי פרטים' : '+ פרטים'}</button>
          <button type="submit" className="add-btn" disabled={!title.trim()}>הוספה</button>
        </div>
        {showNote && <textarea placeholder="פרטים, טלפון, מה בדיוק צריך לעשות..." value={note} onChange={(e) => setNote(e.target.value)} rows={2} />}
      </form>

      <details className="task-done" open={showDone} onToggle={(e) => setShowDone((e.target as HTMLDetailsElement).open)}>
        <summary>✓ בוצעו לאחרונה ({done.length})</summary>
        {done.length === 0 ? <p className="board-empty">עוד לא סומנו משימות.</p> : (
          <ul>
            {done.map((t) => (
              <li key={t.id}>
                <span className="t">{t.title}</span>
                <span className="w">{t.done_at ? new Date(t.done_at).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' }) : ''}</span>
                <button className="linkbtn" onClick={() => reopen(t)}>↩ החזרה</button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

function TaskEditor({ t, onSave, onCancel }: { t: FullTask; onSave: (f: Partial<FullTask>) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(t.title);
  const [note, setNote] = useState(t.note || '');
  const [dept, setDept] = useState(t.dept || 'כללי');
  const [due, setDue] = useState(t.due_date || '');
  const [urgent, setUrgent] = useState(!!t.urgent);
  const save = () => title.trim() && onSave({ title: title.trim(), note: note.trim() || null, dept, due_date: due || null, urgent });
  return (
    <li className="task editing" style={{ ['--c' as string]: DEPTS[dept]?.c }}>
      <div className="task-editor" onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} autoFocus aria-label="כותרת" />
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="פרטים" aria-label="פרטים" />
        <div className="task-add-row">
          <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="מחלקה">
            {Object.keys(DEPTS).map((k) => <option key={k} value={k}>{DEPTS[k].ic} {k}</option>)}
          </select>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="תאריך יעד" />
          {due && <button type="button" className="linkbtn" onClick={() => setDue('')}>בלי תאריך</button>}
          <button type="button" className={`star-btn ${urgent ? 'on' : ''}`} onClick={() => setUrgent((u) => !u)} title="דחוף">⭐</button>
          <button type="button" className="linkbtn" onClick={onCancel}>ביטול</button>
          <button type="button" className="add-btn" onClick={save}>שמירה</button>
        </div>
      </div>
    </li>
  );
}
