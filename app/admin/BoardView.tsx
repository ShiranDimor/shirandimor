'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

// לוח הבקרה של שירן (דף הבית של האדמין) - דשבורד ניהולי.
// סדר: פס עליון עם ציון בריאות → יעדים (רמזור) → הכנסות ותחזית → משפך ומגמות 8 שבועות
// → שירות | ביטולים | שיווק → המשימות שלי | מה מחכה היום → הסקירה היומית.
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
  churnInfo: { left: number; pct: number; names: string[]; failedCharges: number; cancelRequests: number; trialsAtRisk7: number; moneyAtRisk7: number };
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

export default function BoardView({
  board, error, openToday, setOpenToday, onResolve, onReload,
}: {
  board: BoardData | null;
  error: string;
  openToday: string | null;
  setOpenToday: (k: string | null) => void;
  onResolve: (ids: number[]) => void;
  onReload?: () => void;
}) {
  const [taskStats, setTaskStats] = useState<{ open: number; overdue: number; focus: { id: number; title: string; note: string | null; due_date: string | null; dept: string | null }[] } | null>(null);
  const [taskReload, setTaskReload] = useState(0);
  const [madeTask, setMadeTask] = useState<Set<string>>(new Set());

  // כל ריבוע בבורד נפתח/נסגר בלחיצה על הכותרת שלו (נזכר בדפדפן), כדי לא לגלול יותר מדי.
  // עובד על כל .board-panel ועל כרטיסי המחלקות בתחתית, בלי לשנות כל רכיב בנפרד
  useEffect(() => {
    if (!board) return;
    const KEY = 'sd_board_collapsed';
    let collapsed: string[] = [];
    try { collapsed = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { /* */ }
    const root = document.querySelector('.admin-home') || document;
    const boxes = Array.from(root.querySelectorAll<HTMLElement>('.board-panel, .board-dept'));
    const keyOf = (el: HTMLElement) => (el.querySelector('.board-card-head h2, .board-dept-title')?.textContent || '').trim();
    for (const el of boxes) {
      const head = el.querySelector<HTMLElement>('.board-card-head, .board-dept-title');
      if (!head) continue;
      head.classList.add('collapsible-head');
      el.classList.toggle('collapsed', collapsed.includes(keyOf(el)));
    }
    function onClick(e: Event) {
      const t = e.target as HTMLElement;
      if (t.closest('a, button, input, select, textarea, form, .board-chip')) return;
      const head = t.closest<HTMLElement>('.collapsible-head');
      if (!head) return;
      const box = head.closest<HTMLElement>('.board-panel, .board-dept');
      if (!box) return;
      const k = keyOf(box);
      const isCollapsed = box.classList.toggle('collapsed');
      collapsed = isCollapsed ? Array.from(new Set([...collapsed, k])) : collapsed.filter((x) => x !== k);
      try { localStorage.setItem(KEY, JSON.stringify(collapsed)); } catch { /* */ }
    }
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [board]);

  function setAll(close: boolean) {
    const root = document.querySelector('.admin-home') || document;
    const boxes = Array.from(root.querySelectorAll<HTMLElement>('.board-panel, .board-dept'));
    const keys: string[] = [];
    for (const el of boxes) {
      el.classList.toggle('collapsed', close);
      const k = (el.querySelector('.board-card-head h2, .board-dept-title')?.textContent || '').trim();
      if (k) keys.push(k);
    }
    try { localStorage.setItem('sd_board_collapsed', JSON.stringify(close ? keys : [])); } catch { /* */ }
  }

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

  if (error) return <p style={{ color: 'var(--loss)', textAlign: 'center', padding: '20px 0' }}>{error}</p>;
  if (!board) return <p style={{ color: 'var(--text-tertiary)', textAlign: 'center', padding: '20px 0' }}>טוענים את לוח הבקרה...</p>;

  const { kpis, today, review, goals = [], weeks = [], mrrSeries = [], forecast, service, churnInfo, marketing, team = [], teamGaps = {}, decisions = [], livesSoon = [] } = board;
  const goalsUnconfirmed = goals.some((g) => g.confirmed === false);

  async function completeFromFocus(id: number) {
    await authed('/api/admin/tasks', 'POST', { done: id }).catch(() => {});
    setTaskReload((n) => n + 1);
  }

  // 3 הדברים של היום: קודם כסף שבסכנה (חיוב שנכשל / ביטול), אחר כך משימות דחופות ובאיחור, אחר כך להיום
  const todayStr = todayIL();
  const focusItems: { key: string; title: string; note?: string | null; c: string; taskId?: number; alert?: BoardData['today'][number] }[] = [];
  for (const a of today.filter((t) => t.key.startsWith('saved-'))) {
    if (!madeTask.has(a.key)) focusItems.push({ key: `a-${a.key}`, title: `${a.title} (${a.people.length})`, note: a.people.map((p) => p.name).join(', '), c: 'var(--loss)', alert: a });
  }
  for (const t of taskStats?.focus || []) {
    const late = t.due_date && t.due_date < todayStr;
    focusItems.push({ key: `t-${t.id}`, title: t.title, note: late ? `באיחור מ-${formatDate(t.due_date!)}` : t.note, c: late ? 'var(--loss)' : DEPTS[t.dept || 'כללי']?.c || 'var(--lavender)', taskId: t.id });
  }
  focusItems.splice(3);
  const now = new Date();
  const isFriday = now.toLocaleDateString('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }) === 'Fri';
  const hour = Number(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', hour: 'numeric', hour12: false }));
  const greet = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const dateLabel = now.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long' });
  const urgent = today.filter((t) => t.key.startsWith('saved-') || t.key === 'red').length;

  const scored = goals.filter((g) => g.status !== 'none');
  const greenCount = scored.filter((g) => g.status === 'green').length;
  const health = scored.length ? Math.round(((greenCount + 0.5 * scored.filter((g) => g.status === 'yellow').length) / scored.length) * 100) : null;
  const redGoals = scored.filter((g) => g.status === 'red');

  const conv = pct(kpis.trialConversion.continued, kpis.trialConversion.eligible);
  const leadToTrial = pct(kpis.trials.now, kpis.leads.now);
  const mrrGoal = goals.find((g) => g.key === 'mrr')?.target ?? null;

  return (
    <div className="board">
      {/* ===== פס עליון ===== */}
      <section className="board-hero board-top">
        <div className="board-hero-main">
          <HealthRing value={health} />
          <div>
            <h1>{greet} שירן</h1>
            <div className="date">{dateLabel}</div>
            <div className="board-hero-line">
              {goalsUnconfirmed ? 'הציון לפי יעדים שעוד לא אישרת. ' : ''}{health == null ? 'עוד אין מספיק נתונים לציון' :
                redGoals.length === 0 ? `${greenCount} מתוך ${scored.length} יעדים במסלול. אין יעד בסיכון.` :
                `${greenCount} מתוך ${scored.length} יעדים במסלול. בסיכון: ${redGoals.map((g) => g.label).join(', ')}.`}
            </div>
          </div>
        </div>
        <div className="board-chips">
          {urgent > 0
            ? <span className="board-chip red">🔥 {urgent} דחופים</span>
            : <span className="board-chip green">✓ אין שריפות</span>}
          {taskStats && (
            <span className={`board-chip ${taskStats.overdue > 0 ? 'red' : taskStats.open > 0 ? 'gold' : 'green'}`}>
              ✅ {taskStats.open} משימות{taskStats.overdue > 0 ? ` · ${taskStats.overdue} באיחור` : ''}
            </span>
          )}
          {forecast && <span className="board-chip gold">💳 צפי לחודש הבא {ils(forecast.nextMonthExpected)}</span>}
          <button className="board-chip fold-all" onClick={() => setAll(true)}>▴ לסגור הכול</button>
          <button className="board-chip fold-all" onClick={() => setAll(false)}>▾ לפתוח הכול</button>
        </div>
      </section>

      {/* ===== הפוקוס של היום: עד 3 דברים ===== */}
      <section className="board-panel board-focus board-top2">
        <div className="board-card-head">
          <h2><span className="ic" style={{ background: 'rgba(255,45,120,0.18)' }}>🎯</span>3 הדברים של היום</h2>
          <span className="board-sub">אם רק אלה ייעשו היום - היום הצליח</span>
        </div>
        {focusItems.length === 0 ? (
          <p className="board-empty">אין משהו דחוף. אפשר לבחור משימה ולסמן לה ⭐ כדי שתעלה לכאן.</p>
        ) : (
          <ol className="focus-list">
            {focusItems.map((f, i) => (
              <li key={f.key} style={{ ['--c' as string]: f.c }}>
                <span className="num">{i + 1}</span>
                <div className="body"><b>{f.title}</b>{f.note && <span>{f.note}</span>}</div>
                {f.taskId ? (
                  <button className="focus-done" onClick={() => completeFromFocus(f.taskId!)} title="סימון כבוצע">✓ בוצע</button>
                ) : f.alert ? (
                  <button className="mini-btn" onClick={() => toTask(f.alert!)}>➕ למשימות</button>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        {(livesSoon.length > 0 || review?.calendar) && (
          <div className="cal-strip">
            <span className="cal-h">📅 ביומן</span>
            {livesSoon.map((l, i) => <span key={i} className="cal-item"><b>{l.day} {l.time}</b> {l.title}</span>)}
            {review?.calendar && review.calendar.split('\n').filter(Boolean).map((line, i) => <span key={`c${i}`} className="cal-item">{line}</span>)}
          </div>
        )}
      </section>

      {/* ===== יעדים ===== */}
      {goals.length > 0 && (
        <section className="board-panel">
          <div className="board-card-head">
            <h2><span className="ic" style={{ background: 'var(--profit-bg)' }}>🎯</span>יעדים</h2>
            <span className="board-sub">ירוק = במסלול · צהוב = קרוב · אדום = בסיכון · ✏️ לשינוי יעד</span>
          </div>
          {goalsUnconfirmed && (
            <div className="goal-banner">
              <span>⚠️ את היעדים האלה הציע Claude. ציון הבריאות אמיתי רק כשהיעדים שלך: עברי, שני מה שצריך (✏️) ואשרי.</span>
              <button className="add-btn" onClick={async () => { await authed('/api/admin/board', 'POST', { confirmGoals: true }).catch(() => {}); onReload?.(); }}>היעדים נכונים - אישור</button>
            </div>
          )}
          <div className="goal-grid">
            {goals.map((g) => <GoalCard key={g.key} g={g} onSaved={onReload} />)}
          </div>
        </section>
      )}

      {/* ===== הכנסות ותחזית ===== */}
      {forecast && (
        <div className="board-cols">
          <section className="board-panel">
            <div className="board-card-head">
              <h2><span className="ic" style={{ background: 'var(--profit-bg)' }}>📈</span>הכנסה חודשית חוזרת</h2>
              <span className="board-sub">לפי חודש · קו מקווקו = היעד</span>
            </div>
            <div className="mrr-head">
              <div><div className="big">{ils(kpis.paying.revenueNow)}</div><div className="board-sub">החודש</div></div>
              <div><div className="mid">{kpis.paying.now}</div><div className="board-sub">משלמים מלא</div></div>
              <div><div className="mid">{kpis.paying.trialsActive}</div><div className="board-sub">בחודש ₪1</div></div>
            </div>
            <MrrChart series={mrrSeries} goal={mrrGoal} />
          </section>

          <section className="board-panel">
            <div className="board-card-head">
              <h2><span className="ic" style={{ background: 'var(--lavender-bg)' }}>🔮</span>הכסף של החודש הבא</h2>
              <span className="board-sub">כמה צפוי להיכנס, ומה תלוי בך</span>
            </div>
            <div className="fc-big">
              <b>{ils(forecast.nextMonthExpected)}</b>
              <span>צפוי להיכנס בחודש הבא</span>
            </div>
            <div className="fc-calc">
              <div><span>{kpis.paying.now} משלמים קבועים</span><b>{ils(forecast.payersMrr)}</b></div>
              <div><span>{forecast.trialsActive} בחודש ₪1 × ₪400 × {forecast.convRateUsed}% שימשיכו</span><b>+{ils(forecast.nextMonthExpected - forecast.payersMrr)}</b></div>
              <div className="range"><span>אם אף אחד מה-₪1 לא ימשיך / אם כולם ימשיכו</span><b>{ils(forecast.nextMonthLow)} – {ils(forecast.nextMonthHigh)}</b></div>
            </div>
            <p className="board-kpi-note" style={{ margin: '8px 0' }}>
              {forecast.convIsAssumption ? `ה-${forecast.convRateUsed}% הוא היעד שלך. אחרי החיובים הראשונים זה יתעדכן לפי מה שקרה באמת.` : 'האחוז מחושב ממה שקרה בפועל עד עכשיו.'}
              {' '}מה שמזיז את המספר: כמה מה-₪1 נשארים אחרי החיוב הראשון.
            </p>
            {(() => {
              const firsts = forecast.next7.filter((c) => c.trial);
              return (
                <>
                  <div className="fc-sub">חיוב ראשון של ₪400 ב-7 הימים הקרובים ({firsts.length} · {ils(firsts.reduce((a, c) => a + c.amount, 0))}) - הודעה קצרה לפני מעלה את הסיכוי שימשיכו. מסמנים במאנדיי בעמודה "שלחתי ווטסאפ" והבורד מתעדכן לבד</div>
                  <ul className="fc-list">
                    {firsts.map((c, i) => (
                      <li key={i}>
                        <span className="d">{formatDate(c.date)}</span>
                        <span className="n">{c.name}</span>
                        {c.sentAt ? <span className="task-tag" style={{ ['--c' as string]: 'var(--profit)' }}>✓ שלחת {formatDate(c.sentAt)}</span> : <span className="task-tag late">עוד לא נשלח</span>}
                        <span className="a">{ils(c.amount)}</span>
                      </li>
                    ))}
                    {firsts.length === 0 && <li className="board-empty">אין חיובים ראשונים השבוע</li>}
                  </ul>
                </>
              );
            })()}
          </section>
        </div>
      )}

      {/* ===== משימות + מה מחכה היום (בטלפון עולה מיד אחרי הפס העליון) ===== */}
      <div className="board-cols board-do">
        <TasksPanel onStats={setTaskStats} reloadKey={taskReload} />

        <section className="board-panel board-today">
          <div className="board-card-head">
            <h2><span className="ic" style={{ background: 'var(--loss-bg)' }}>🔔</span>מה מחכה לך היום</h2>
            <span className="board-sub">מתעדכן לבד מהנתונים · לפי כסף</span>
          </div>
          {today.length === 0 ? (
            <p className="board-empty">אין כלום שמחכה לך. הכול רץ 🎉</p>
          ) : (
            <ul className="board-today-list">
              {today.map((item) => {
                const open = openToday === item.key;
                const st = TODAY_STYLE[item.key] || { c: 'var(--lavender)', ic: '•' };
                return (
                  <li key={item.key}>
                    <div className="board-today-row" style={{ ['--c' as string]: st.c, cursor: item.people.length ? 'pointer' : 'default' }}
                      onClick={() => item.people.length && setOpenToday(open ? null : item.key)}>
                      <span className="ic">{st.ic}</span>
                      <span className="board-today-title">{item.title}</span>
                      {item.people.length > 0 && <span className="board-today-count">{item.people.length}</span>}
                      {item.link && (
                        <Link href={item.link} className="board-today-link" onClick={(e) => e.stopPropagation()}>לעמוד ←</Link>
                      )}
                      <button className={`mini-btn ${madeTask.has(item.key) ? 'ok' : ''}`} disabled={madeTask.has(item.key)}
                        onClick={(e) => { e.stopPropagation(); toTask(item); }} title="להוסיף למשימות שלי">
                        {madeTask.has(item.key) ? '✓ במשימות' : '➕ משימה'}
                      </button>
                    </div>
                    {open && (
                      <div className="board-today-people">
                        {item.people.map((p, i) => (
                          <div key={i} className="board-person">
                            <span>{p.name}</span>
                            {p.phone && <a href={`tel:${p.phone}`} className="board-phone">{p.phone}</a>}
                            {p.note && <span className="board-person-note">{p.note}</span>}
                            <button className={`mini-btn ${madeTask.has(`${item.key}:${p.name}`) ? 'ok' : ''}`} disabled={madeTask.has(`${item.key}:${p.name}`)}
                              onClick={() => toTask(item, p)}>{madeTask.has(`${item.key}:${p.name}`) ? '✓' : '➕ משימה'}</button>
                          </div>
                        ))}
                        {item.boardItemIds && item.boardItemIds.length > 0 && (
                          <button className="btn-outline" style={{ marginTop: '8px', width: '100%' }} onClick={() => onResolve(item.boardItemIds!)}>סימון כטופל</button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* ===== הצוות (סוכנים) + יומן החלטות ===== */}
      {(team.length > 0 || decisions.length > 0) && (
        <div className="board-cols">
          <TeamPanel team={team} gaps={teamGaps} />
          <DecisionsPanel decisions={decisions} onChanged={onReload} />
        </div>
      )}

      {/* ===== הסקירה היומית ===== */}
      <section className="board-panel board-review">
        <div className="board-card-head">
          <h2><span className="ic" style={{ background: 'var(--lavender-bg)' }}>☕</span>הסקירה היומית</h2>
          <span className="board-sub">{review ? `נכתבה ${formatDate(review.review_date)}` : 'כל בוקר, 10 דקות'}</span>
        </div>
        {review ? (
          <>
            <p className="board-headline">{review.headline}</p>
            <div className="board-review-grid">
              {review.numbers && <ReviewBlock c="var(--c-subs)" title="📊 אתמול במספרים" text={review.numbers} />}
              {review.agents_did && <ReviewBlock c="var(--c-mentor)" title="🤖 מה הסוכנים עשו לבד" text={review.agents_did} />}
              {review.social_ads && <ReviewBlock c="var(--c-mkt)" title="📣 סושיאל וקמפיין" text={review.social_ads} />}
              {(isFriday || review.weekly) && review.weekly && <ReviewBlock c="var(--c-sales)" title="📈 המגמה של השבוע" text={review.weekly} />}
            </div>
            {review.decision && (
              <div className="board-decision">
                <span>🎯 החלטה אחת להיום</span>
                <p>{review.decision}</p>
              </div>
            )}
          </>
        ) : (
          <p className="board-empty">הסקירה הראשונה תופיע כאן מחר בבוקר.</p>
        )}
      </section>
      <div className="board-divider"><span>פירוט לפי מחלקה</span></div>

      {/* ===== משפך ומגמות ===== */}
      <section className="board-panel">
        <div className="board-card-head">
          <h2><span className="ic" style={{ background: 'rgba(255,45,120,0.18)' }}>🧲</span>משפך ומגמות</h2>
          <span className="board-sub">השבוע · ו-8 השבועות האחרונים</span>
        </div>
        <div className="board-funnel">
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-mkt)' }}><div className="n">{kpis.leads.now}</div><div className="l">לידים השבוע</div>{trend(kpis.leads.now, kpis.leads.prev)}</div>
          <div className="board-arrow">←<span className="p">{leadToTrial != null ? `${leadToTrial}%` : '-'}</span>נרשמו</div>
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-sales)' }}><div className="n">{kpis.trials.now}</div><div className="l">הצטרפו ב-₪1</div>{trend(kpis.trials.now, kpis.trials.prev)}</div>
          <div className="board-arrow">←<span className="p">{conv != null ? `${conv}%` : '-'}</span>המשיכו</div>
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-subs)' }}><div className="n">{kpis.paying.now}</div><div className="l">משלמים</div><span className="board-trend">{ils(kpis.paying.revenueNow)} בחודש</span></div>
        </div>
        {kpis.leads.bySource.length > 0 && (
          <div className="src-bar">
            {kpis.leads.bySource.map((s, i) => (
              <span key={s.label} style={{ flex: s.count, background: ['var(--c-mkt)', 'var(--c-sales)', 'var(--c-content)', 'var(--c-mentor)'][i % 4] }} title={`${s.label}: ${s.count}`} />
            ))}
          </div>
        )}
        {kpis.leads.bySource.length > 0 && (
          <div className="src-legend">
            {kpis.leads.bySource.map((s, i) => (
              <span key={s.label}><i style={{ background: ['var(--c-mkt)', 'var(--c-sales)', 'var(--c-content)', 'var(--c-mentor)'][i % 4] }} />{s.label} {s.count}</span>
            ))}
          </div>
        )}
        {(kpis.leads.pushOnly || 0) > 0 && (
          <p className="board-kpi-note" style={{ marginTop: 6 }}>שימי לב: {kpis.leads.pushOnly} מתוך {kpis.leads.now} הלידים רק הפעילו התראות באתר, בלי להשאיר פרטים או ללחוץ לתשלום.</p>
        )}
        {weeks.length > 0 && (
          <div className="mini-grid">
            <MiniBars title="לידים בשבוע" c="var(--c-mkt)" data={weeks.map((w) => ({ label: w.label, v: w.leads }))} />
            <MiniBars title="הצטרפויות ₪1 בשבוע" c="var(--c-sales)" data={weeks.map((w) => ({ label: w.label, v: w.trials }))} />
            <MiniBars title="עזבו בשבוע" c="var(--loss)" data={weeks.map((w) => ({ label: w.label, v: w.left }))} />
          </div>
        )}
      </section>

      {/* ===== שירות | ביטולים | שיווק ===== */}
      {service && churnInfo && marketing && (
        <div className="board-cols3">
          <section className="board-panel dept-panel" style={{ ['--c' as string]: 'var(--c-subs)' }}>
            <div className="board-card-head">
              <h2><span className="ic">🤝</span>שירות למנויים</h2>
              <Link href="/admin/push-subscriptions" className="board-today-link">לעמוד ←</Link>
            </div>
            <Gauge label="מנויים שההתראות מגיעות אליהם" value={service.reachPct} goal={goals.find((g) => g.key === 'reach')?.target ?? 90} sub={`${service.reachable} מתוך ${service.activeTotal}`} />
            <div className="stat-list">
              <Stat label="התראות שנשלחו השבוע" value={service.notifications7} />
              <Stat label="הגיעו בפועל למכשיר" value={service.deliveryPct != null ? `${service.deliveryPct}%` : '-'} />
              <Stat label="מנויים באדום" value={service.red} bad={service.red > 0} />
              <Stat label="מצטרפים חדשים בלי התראות" value={service.noPushNew} bad={service.noPushNew > 0} />
              <Stat label="תלמידי ליווי מחכים לך" value={service.mentoringPending} bad={service.mentoringPending > 0} />
              <Stat label="שיחות עם דור השבוע" value={`${service.dorChats7}${service.dorLeads7 ? ` · ${service.dorLeads7} לא מנויים` : ''}`} />
              <Stat label="חבר מביא חבר: הצטרפו דרך לינק" value={service.referralsJoined ?? 0} />
              <Stat label="חודש חינם שמחכה שתתני ב-Grow" value={service.referralsDue ?? 0} warn={(service.referralsDue ?? 0) > 0} />
            </div>
          </section>

          <section className="board-panel dept-panel" style={{ ['--c' as string]: 'var(--loss)' }}>
            <div className="board-card-head">
              <h2><span className="ic">🚪</span>ביטולים ושימור</h2>
              <Link href="/admin/subscribers" className="board-today-link">לעמוד ←</Link>
            </div>
            <Gauge label="עזיבה ב-30 הימים האחרונים" value={churnInfo.pct} goal={goals.find((g) => g.key === 'churn')?.target ?? 6} down max={20} sub={`${churnInfo.left} עזבו`} />
            <div className="stat-list">
              <Stat label="חיובים שנכשלו (Grow)" value={churnInfo.failedCharges} bad={churnInfo.failedCharges > 0} />
              <Stat label="בקשות ביטול פתוחות" value={churnInfo.cancelRequests} bad={churnInfo.cancelRequests > 0} />
              <Stat label="חיוב ראשון אחרי ₪1 ב-7 ימים" value={`${churnInfo.trialsAtRisk7} · ${ils(churnInfo.moneyAtRisk7)}`} warn={churnInfo.trialsAtRisk7 > 0} />
            </div>
            {churnInfo.names.length > 0 && <p className="board-kpi-note" style={{ marginTop: 8 }}>עזבו ב-30 יום: {churnInfo.names.join(', ')}</p>}
          </section>

          <section className="board-panel dept-panel" style={{ ['--c' as string]: 'var(--c-mkt)' }}>
            <div className="board-card-head">
              <h2><span className="ic">📣</span>שיווק וקמפיין</h2>
              <Link href="/admin/marketing" className="board-today-link">לעמוד ←</Link>
            </div>
            <div className="fc-row">
              <div className="fc-box"><span>הוצאה ב-7 ימים</span><b>{ils(marketing.spend7)}</b><em>{marketing.adSubs7} מנויים מהמודעות · מאז 29.11</em></div>
              <div className="fc-box"><span>עלות למנוי</span><b className={marketing.costPerSub != null && marketing.costPerSub > (goals.find((g) => g.key === 'cost_per_sub')?.target ?? 60) ? 'bad' : ''}>{ils(marketing.costPerSub)}</b><em>יעד {ils(goals.find((g) => g.key === 'cost_per_sub')?.target ?? 60)}</em></div>
            </div>
            {marketing.daily.length > 0 && (
              <MiniBars title="הוצאה יומית על מודעות" c="var(--c-mkt)" unit="₪" data={marketing.daily.map((d) => ({ label: formatDate(d.date), v: d.spend }))} />
            )}
            <div className="stat-list">
              <Stat label="עוקבים" value={marketing.followers != null ? `${marketing.followers.toLocaleString('he-IL')}${marketing.followers7 ? ` (${marketing.followers7 > 0 ? '+' : ''}${marketing.followers7} בשבוע)` : ''}` : '-'} />
              <Stat label="השלימו תשלום אחרי לחיצה (7 ימים)" value={marketing.paymentCompletion7 != null ? `${marketing.paymentCompletion7}%` : '-'} />
            </div>
            {marketing.reportDate && <p className="board-kpi-note" style={{ marginTop: 6 }}>מהדוח של סוכן השיווק · {formatDate(marketing.reportDate)}</p>}
          </section>
        </div>
      )}

    </div>
  );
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

type TaskStats = { open: number; overdue: number; focus: { id: number; title: string; note: string | null; due_date: string | null; dept: string | null }[] };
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
  const today = todayIL();

  function report(list: FullTask[]) {
    // פוקוס: דחוף + באיחור + להיום, לפי הסדר הזה
    const rank = (t: FullTask) => (t.urgent ? 0 : 3) + (t.due_date && t.due_date < today ? 0 : t.due_date === today ? 1 : 2);
    const focus = list.filter((t) => t.urgent || (t.due_date && t.due_date <= today)).sort((a, b) => rank(a) - rank(b) || (a.due_date || '').localeCompare(b.due_date || ''));
    onStats({ open: list.length, overdue: list.filter((t) => t.due_date && t.due_date < today).length, focus });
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
