'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

// לוח הבקרה של שירן (דף הבית של האדמין) - בורד ויזואלי בצבעים.
// סדר: פס עליון → חמשת המספרים → המשפך → [המשימות שלי | מה מחכה לך היום] → הסקירה היומית.
// הנתונים: /api/admin/board (lib/board.ts), המשימות: /api/admin/tasks (טבלת ceo_tasks).

export type BoardData = {
  kpis: {
    leads: { now: number; prev: number; bySource: { label: string; count: number }[] };
    trials: { now: number; prev: number };
    trialConversion: { eligible: number; continued: number; upcoming: { name: string; date: string }[] };
    paying: { now: number; trialsActive: number; revenueNow: number | null; revenuePrev: number | null };
    churn: { left: number; pct: number; names: string[] };
  };
  today: { key: string; title: string; people: { name: string; phone?: string | null; note?: string | null }[]; link?: string; boardItemIds?: number[] }[];
  review: { review_date: string; headline: string; numbers: string | null; agents_did: string | null; social_ads: string | null; decision: string | null; weekly: string | null } | null;
};

type Task = { id: number; title: string; note: string | null; dept: string | null; due_date: string | null; source: string | null };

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
  red: { c: 'var(--loss)', ic: '🔴' },
  abandoned: { c: 'var(--c-sales)', ic: '🛒' },
  'no-push': { c: 'var(--c-subs)', ic: '🔕' },
  drafts: { c: 'var(--c-mkt)', ic: '📝' },
  mentoring: { c: 'var(--c-mentor)', ic: '🧭' },
};

function trend(now: number, prev: number) {
  if (now === prev) return <span className="board-trend">כמו בשבוע שעבר</span>;
  const up = now > prev;
  return <span className={`board-trend ${up ? 'up' : 'down'}`}>{up ? '▲' : '▼'} מול {prev} בשבוע שעבר</span>;
}

function ils(n: number | null) {
  return n == null ? '-' : `₪${n.toLocaleString('he-IL')}`;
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

export default function BoardView({
  board, error, openToday, setOpenToday, onResolve,
}: {
  board: BoardData | null;
  error: string;
  openToday: string | null;
  setOpenToday: (k: string | null) => void;
  onResolve: (ids: number[]) => void;
}) {
  const [taskCount, setTaskCount] = useState<number | null>(null);

  if (error) return <p style={{ color: 'var(--loss)', textAlign: 'center', padding: '20px 0' }}>{error}</p>;
  if (!board) return <p style={{ color: 'var(--text-tertiary)', textAlign: 'center', padding: '20px 0' }}>טוענים את לוח הבקרה...</p>;

  const { kpis, today, review } = board;
  const now = new Date();
  const isFriday = now.toLocaleDateString('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }) === 'Fri';
  const hour = Number(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', hour: 'numeric', hour12: false }));
  const greet = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const dateLabel = now.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long' });
  const waitingPeople = today.reduce((s, t) => s + Math.max(t.people.length, 1), 0);
  const urgent = today.filter((t) => t.key.startsWith('saved-') || t.key === 'red').length;

  const conv = pct(kpis.trialConversion.continued, kpis.trialConversion.eligible);
  const leadToTrial = pct(kpis.trials.now, kpis.leads.now);

  return (
    <div className="board">
      {/* פס עליון */}
      <section className="board-hero">
        <div>
          <h1>{greet} שירן ✨</h1>
          <div className="date">{dateLabel}</div>
        </div>
        <div className="board-chips">
          {taskCount != null && (
            <span className={`board-chip ${taskCount > 0 ? 'gold' : 'green'}`}>✅ {taskCount > 0 ? `${taskCount} משימות פתוחות` : 'כל המשימות בוצעו'}</span>
          )}
          {urgent > 0
            ? <span className="board-chip red"><span className="dot" style={{ background: 'var(--loss)' }} />{urgent} דברים דחופים</span>
            : <span className="board-chip green"><span className="dot" style={{ background: 'var(--profit)' }} />אין שריפות</span>}
          <span className="board-chip">⏳ {waitingPeople} מחכים לך</span>
        </div>
      </section>

      {/* חמשת המספרים */}
      <section className="board-kpis">
        <Kpi c="var(--c-mkt)" ic="📣" label="לידים השבוע" value={kpis.leads.now}>
          {trend(kpis.leads.now, kpis.leads.prev)}
          {kpis.leads.bySource.length > 0 && (
            <div className="board-kpi-note">{kpis.leads.bySource.map((s) => `${s.label} ${s.count}`).join(' · ')}</div>
          )}
        </Kpi>
        <Kpi c="var(--c-sales)" ic="🎟️" label="הרשמות ₪1 השבוע" value={kpis.trials.now}>
          {trend(kpis.trials.now, kpis.trials.prev)}
        </Kpi>
        <Kpi c="var(--c-content)" ic="🔁" label="₪1 שהמשיכו כמשלמים" value={conv != null ? `${conv}%` : '-'}>
          <Meter value={conv ?? 0} target={60} />
          <span className="board-kpi-note">
            {conv != null ? `${kpis.trialConversion.continued} מתוך ${kpis.trialConversion.eligible} · יעד 60%` : 'עוד אין מי שעבר חיוב · יעד 60%'}
          </span>
          {kpis.trialConversion.upcoming.length > 0 && (
            <div className="board-kpi-note">חיוב קרוב: {kpis.trialConversion.upcoming.map((u) => `${u.name} ${formatDate(u.date)}`).join(' · ')}</div>
          )}
        </Kpi>
        <Kpi c="var(--c-subs)" ic="💎" label="משלמים והכנסה" value={kpis.paying.now}>
          <span className="board-trend up">+{kpis.paying.trialsActive} בחודש ₪1</span>
          <div className="board-kpi-note">החודש {ils(kpis.paying.revenueNow)} · החודש שעבר {ils(kpis.paying.revenuePrev)}</div>
        </Kpi>
        <Kpi c={kpis.churn.pct > 6 ? 'var(--loss)' : 'var(--profit)'} ic="🚪" label="עזבו החודש" value={kpis.churn.left}>
          <Meter value={kpis.churn.pct} target={6} max={15} />
          <span className={`board-kpi-note`}>{kpis.churn.pct}% · יעד מתחת ל-6%</span>
        </Kpi>
      </section>

      {/* המשפך */}
      <section className="board-panel">
        <div className="board-card-head">
          <h2><span className="ic" style={{ background: 'rgba(255,45,120,0.18)' }}>🧲</span>המשפך השבוע</h2>
          <span className="board-sub">מתעניין → ₪1 → משלם</span>
        </div>
        <div className="board-funnel">
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-mkt)' }}><div className="n">{kpis.leads.now}</div><div className="l">לידים</div></div>
          <div className="board-arrow">←<span className="p">{leadToTrial != null ? `${leadToTrial}%` : '-'}</span>נרשמו</div>
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-sales)' }}><div className="n">{kpis.trials.now}</div><div className="l">חודש ב-₪1</div></div>
          <div className="board-arrow">←<span className="p">{conv != null ? `${conv}%` : '-'}</span>המשיכו</div>
          <div className="board-stage" style={{ ['--c' as string]: 'var(--c-subs)' }}><div className="n">{kpis.paying.now}</div><div className="l">משלמים</div></div>
        </div>
      </section>

      {/* משימות + מה מחכה היום */}
      <div className="board-cols">
        <TasksPanel onCount={setTaskCount} />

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
                    </div>
                    {open && (
                      <div className="board-today-people">
                        {item.people.map((p, i) => (
                          <div key={i} className="board-person">
                            <span>{p.name}</span>
                            {p.phone && <a href={`tel:${p.phone}`} className="board-phone">{p.phone}</a>}
                            {p.note && <span className="board-person-note">{p.note}</span>}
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

      {/* הסקירה היומית */}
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
    </div>
  );
}

function Kpi({ c, ic, label, value, children }: { c: string; ic: string; label: string; value: number | string; children?: React.ReactNode }) {
  return (
    <div className="board-kpi" style={{ ['--c' as string]: c }}>
      <div className="board-kpi-top">
        <span className="board-kpi-label">{label}</span>
        <span className="board-kpi-ic">{ic}</span>
      </div>
      <div className="board-kpi-value">{value}</div>
      {children}
    </div>
  );
}

// פס התקדמות מול יעד (הקו הלבן = היעד)
function Meter({ value, target, max = 100 }: { value: number; target: number; max?: number }) {
  const w = Math.max(0, Math.min(100, (value / max) * 100));
  const t = Math.min(100, (target / max) * 100);
  return (
    <div className="board-meter">
      <i style={{ width: `${w}%` }} />
      <b style={{ right: `${t}%` }} />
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

// ===== המשימות שלי - מסמנים וי והמשימה נעלמת. רואים רק מה שפתוח =====
function TasksPanel({ onCount }: { onCount: (n: number) => void }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [doneToday, setDoneToday] = useState(0);
  const [leaving, setLeaving] = useState<Set<number>>(new Set());
  const [lastDone, setLastDone] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [dept, setDept] = useState('כללי');
  const [due, setDue] = useState('');
  const [err, setErr] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function call(method: 'GET' | 'POST', body?: unknown) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/admin/tasks', {
      method,
      headers: { Authorization: `Bearer ${session?.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'שגיאה');
    return data;
  }

  async function load() {
    try {
      const data = await call('GET');
      setTasks(data.tasks);
      setDoneToday(data.doneToday);
      onCount(data.tasks.length);
      setErr('');
    } catch {
      setErr('לא הצלחנו לטעון את המשימות');
      setTasks((t) => t ?? []);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function complete(t: Task) {
    setLeaving((s) => new Set(s).add(t.id));
    setLastDone(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setLastDone(null), 6000);
    await call('POST', { done: t.id }).catch(() => setErr('הסימון לא נשמר'));
    setTimeout(() => {
      setTasks((list) => {
        const next = (list || []).filter((x) => x.id !== t.id);
        onCount(next.length);
        return next;
      });
      setDoneToday((n) => n + 1);
      setLeaving((s) => { const n = new Set(s); n.delete(t.id); return n; });
    }, 380);
  }

  async function undo() {
    if (!lastDone) return;
    const id = lastDone.id;
    setLastDone(null);
    await call('POST', { undo: id }).catch(() => {});
    load();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await call('POST', { add: { title, dept, due_date: due || null } });
      setTitle(''); setDue('');
      load();
    } catch {
      setErr('המשימה לא נשמרה');
    }
  }

  const today = todayIL();
  const open = tasks?.length ?? 0;
  const total = open + doneToday;
  const progress = total > 0 ? Math.round((doneToday / total) * 100) : 0;

  return (
    <section className="board-panel board-tasks">
      <div className="board-card-head">
        <h2><span className="ic" style={{ background: 'rgba(255,45,120,0.18)' }}>✅</span>המשימות שלי</h2>
        <span className="board-sub">{open} פתוחות</span>
      </div>

      <div className="task-progress">
        <div className="board-meter"><i style={{ width: `${progress}%` }} /></div>
        <span>{doneToday} בוצעו היום</span>
      </div>

      {err && <p style={{ color: 'var(--loss)', fontSize: 12.5, marginBottom: 8 }}>{err}</p>}
      {tasks == null ? (
        <p className="board-empty">טוענים משימות...</p>
      ) : tasks.length === 0 ? (
        <p className="board-empty">אין משימות פתוחות. הכול בוצע 🎉</p>
      ) : (
        <ul className="task-list">
          {tasks.map((t) => {
            const d = DEPTS[t.dept || 'כללי'] || DEPTS['כללי'];
            const when = !t.due_date ? null : t.due_date < today ? 'late' : t.due_date === today ? 'today' : 'later';
            return (
              <li key={t.id} className={`task ${leaving.has(t.id) ? 'done' : ''}`} style={{ ['--c' as string]: d.c }}>
                <button className="task-check" onClick={() => complete(t)} aria-label="סימון כבוצע" title="סימון כבוצע">✓</button>
                <div className="task-body">
                  <div className="task-title">{t.title}</div>
                  {t.note && <div className="task-note">{t.note}</div>}
                  <div className="task-tags">
                    <span className="task-tag">{d.ic} {t.dept || 'כללי'}</span>
                    {when === 'late' && <span className="task-tag late">באיחור · {formatDate(t.due_date!)}</span>}
                    {when === 'today' && <span className="task-tag today">להיום</span>}
                    {when === 'later' && <span className="task-tag later">עד {formatDate(t.due_date!)}</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {lastDone && (
        <div className="task-toast">
          <span>✓ בוצע: {lastDone.title}</span>
          <button onClick={undo}>ביטול</button>
        </div>
      )}

      <form className="task-add" onSubmit={add}>
        <input type="text" placeholder="משימה חדשה..." value={title} onChange={(e) => setTitle(e.target.value)} />
        <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="מחלקה">
          {Object.keys(DEPTS).map((k) => <option key={k} value={k}>{DEPTS[k].ic} {k}</option>)}
        </select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="תאריך יעד" />
        <button type="submit">הוספה</button>
      </form>
    </section>
  );
}
