'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TradeDetail, tradeTone } from '@/components/mentoring/TradeCard';
import { BAD_MENTAL, MENTAL_TAGS, STRESS_LABEL, STYLE_LABEL, VERDICT_META, fmtDate, fmtR, fmtUsd, isOpenTrade, isOverRisk, journalStats, pointValue, type MentoringTrade, type TradeStyle } from '@/lib/mentoring';

// היומן כדשבורד: שורת נתונים, עקומת R מצטברת, תובנות אוטומטיות, סינון, ורשימה קומפקטית לפי
// חודשים. לחיצה על עסקה פותחת חלון עם כל הפרטים והמשוב. בנוי לעשרות ומאות עסקאות.

type Filter = 'all' | 'new' | 'pending' | 'open' | 'win' | 'loss';

const FUT = ['MNQ', 'NQ', 'MES', 'ES', 'MGC', 'STOCK'];

function px(v: number | null | undefined) {
  if (v == null) return '—';
  const n = Number(v);
  return n >= 100 ? n.toFixed(2).replace(/\.00$/, '') : n >= 1 ? n.toFixed(2) : n.toFixed(4);
}

// כרטיס פוזיציה פתוחה - באותו עיצוב כמו העסקאות הפתוחות בתיק של שירן (/portfolio), ובנוסף
// בתוך הכרטיס: הסיבה לכניסה והצד המנטלי שלו, וההערה של שירן - בלי לפתוח כלום
function OpenPosition({ t, onOpen, isNew }: { t: MentoringTrade; onOpen: () => void; isNew: boolean }) {
  const pv = pointValue(t.instrument);
  const qty = t.contracts || 1;
  const sign = t.direction === 'long' ? 1 : -1;
  const cur = t.current_price != null ? Number(t.current_price) : null;
  const risk = t.entry_price != null && t.stop_price != null ? Math.abs(t.entry_price - t.stop_price) * qty * pv : null;
  const pnl = cur != null && t.entry_price != null ? (cur - t.entry_price) * sign * qty * pv : null;
  const r = pnl != null && risk ? pnl / risk : null;
  const pct = cur != null && t.entry_price ? ((cur - t.entry_price) / t.entry_price) * 100 * sign : 0;
  const isPositive = pct >= 0;
  const days = Math.max(0, Math.round((Date.now() - new Date(t.traded_at).getTime()) / 86400000));
  const symbol = t.instrument === 'STOCK' ? 'מניה' : t.instrument;
  const verdict = t.coach_verdict ? VERDICT_META[t.coach_verdict] : null;
  const isFut = FUT.slice(0, 5).includes(t.instrument);

  // 0% = סטופ (שמאל), 100% = יעד (ימין) - בדיוק כמו בתיק
  let barPos = Math.min(100, Math.max(0, 50 + pct));
  if (t.entry_price != null && t.stop_price != null && t.target_price != null && t.target_price !== t.stop_price) {
    const price = cur ?? t.entry_price;
    barPos = Math.min(100, Math.max(0, ((price - t.stop_price) / (t.target_price - t.stop_price)) * 100));
  }
  const col = isPositive ? 'var(--profit)' : 'var(--loss)';
  const tags = t.mental_tags || [];
  const usd = (v: number | null | undefined) => (v == null ? '—' : `$${px(v)}`);

  return (
    <div className={`tpc-card mj-tpc ${isPositive ? 'win' : 'lose'}${isNew ? ' new' : ''}`} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}>
      <div className="tpc-glow"></div>
      <div className="tpc-inner">
        <div className="tpc-head">
          <div className="tpc-sym-wrap">
            <div className="tpc-sym"><b>{symbol}</b></div>
            <div style={{ display: 'flex', gap: 6 }}>
              <span className={`direction-mark ${t.direction}`} style={{ border: `1px solid ${isPositive ? 'rgba(61,220,132,0.4)' : 'rgba(255,92,92,0.4)'}`, borderRadius: 5, padding: '2px 7px', fontSize: 9.5 }}>
                {t.direction === 'long' ? 'LONG' : 'SHORT'}
              </span>
              <span className="mj-qty">{qty} {isFut ? 'חוזים' : 'מניות'}</span>
            </div>
          </div>
          <div className="tpc-pct-wrap">
            {cur != null ? (
              <>
                <div className={`tpc-pct ${isPositive ? 'pos' : 'neg'}`} dir="ltr">{isPositive ? '+' : '-'}{Math.abs(pct).toFixed(2)}%</div>
                <div className="tpc-pct-label"><span dir="ltr"><b style={{ color: col }}>{fmtUsd(Math.round(pnl as number))}</b>{r != null ? ` · ${rTxt(r)}` : ''}</span></div>
              </>
            ) : (
              <div className="tpc-pct-label">{isFut ? 'אין מחיר חי לחוזים' : 'טוען מחיר...'}</div>
            )}
          </div>
        </div>

        <div className="tpc-meta-line">נפתחה <b>{fmtDate(t.traded_at)}</b> · {days === 0 ? 'היום' : `${days} ימים בעסקה`} · סיכון <b>{risk != null ? `$${Math.round(risk)}` : '—'}</b></div>
        {cur != null && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
            <span className="tpc-live-dot" style={{ background: col, boxShadow: `0 0 5px ${col}` }}></span>
            מחיר נוכחי: ${px(cur)}
          </div>
        )}

        <div className="tpc-bar">
          <div className="tpc-risk" style={{ width: '100%', background: isPositive ? 'rgba(61,220,132,0.12)' : 'rgba(255,92,92,0.12)' }}></div>
          <div className="tpc-fill" style={{ left: '0%', width: `${barPos}%`, background: col, boxShadow: 'none' }}></div>
          <div className="tpc-now" style={{ left: `${barPos}%`, boxShadow: '0 0 0 2px var(--teal)' }}></div>
          <div className="tpc-now-label" style={{ left: `${barPos}%` }}>${px(cur ?? t.entry_price)}</div>
        </div>

        <div className="tpc-foot3">
          <div className="tpc-foot3-item stop"><div className="lbl">🛡 סטופ</div><div className="val">{usd(t.stop_price)}</div></div>
          <div className="tpc-foot3-item entry"><div className="lbl">כניסה</div><div className="val">{usd(t.entry_price)}</div></div>
          <div className="tpc-foot3-item target"><div className="lbl">🕐 יעד</div><div className="val">{usd(t.target_price)}</div></div>
        </div>

        <div className="mj-conv">
          <div className="mj-conv-row">
            <span className="mj-conv-who me">הסיבה לכניסה</span>
            <p>{t.entry_reason || '—'}</p>
          </div>
          {(t.stress_level || tags.length > 0 || t.mental_note) ? (
            <div className="mj-conv-row">
              <span className="mj-conv-who me">🧠 מנטלי</span>
              <div>
                {t.stress_level ? <span className="mj-conv-stress">לחץ {t.stress_level}/5 · {STRESS_LABEL[t.stress_level]}</span> : null}
                {tags.length > 0 && <span className="mt-mental-tags" style={{ marginTop: 4 }}>{tags.map((m) => <span key={m} className={BAD_MENTAL.has(m) ? 'bad' : 'good'}>{m}</span>)}</span>}
                {t.mental_note && <p>{t.mental_note}</p>}
              </div>
            </div>
          ) : (
            <div className="mj-conv-row"><span className="mj-conv-who me">🧠 מנטלי</span><p className="mj-conv-empty">עוד לא מולא - אפשר להשלים בעריכה</p></div>
          )}
          <div className={`mj-conv-row coach${t.coach_comment ? '' : ' empty'}`}>
            <span className="mj-conv-who"><span className="mt-avatar" style={{ width: 20, height: 20, fontSize: 10 }}>ש</span> שירן{verdict ? ` · ${verdict.icon} ${verdict.label}` : ''}{isNew ? <i className="mj-newdot" style={{ marginInlineStart: 6 }} /> : null}</span>
            <p>{t.coach_comment || '⏳ ממתינה להערה'}</p>
          </div>
        </div>
        <div className="mj-tpc-more">לכל הפרטים, הגרפים והעריכה ←</div>
      </div>
    </div>
  );
}

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function rValue(t: MentoringTrade): number | null {
  return t.r_multiple != null ? Number(t.r_multiple) : null;
}

function avg(nums: number[]) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

function rTxt(v: number | null) {
  if (v == null) return '—';
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}R`;
}

type Insight = { tone: 'g' | 'b' | 'w' | 'n'; text: ReactNode };

function buildInsights(real: MentoringTrade[]): Insight[] {
  const closed = real.filter((t) => !isOpenTrade(t) && rValue(t) != null);
  if (closed.length < 3) return [];
  const out: Insight[] = [];

  const inPlan = closed.filter((t) => t.followed_plan === true).map((t) => rValue(t) as number);
  const offPlan = closed.filter((t) => t.followed_plan === false).map((t) => rValue(t) as number);
  if (inPlan.length && offPlan.length) {
    const a = avg(inPlan) as number;
    const b = avg(offPlan) as number;
    out.push({ tone: a > b ? 'g' : 'w', text: <>לפי התוכנית: <b className="num">{rTxt(a)}</b> לעסקה בממוצע · מחוץ לתוכנית: <b className="num">{rTxt(b)}</b></> });
  } else if (offPlan.length === 0 && inPlan.length >= 3) {
    out.push({ tone: 'g', text: <>כל {inPlan.length} העסקאות האחרונות היו לפי התוכנית</> });
  }

  const group = (key: (t: MentoringTrade) => string | null) => {
    const m = new Map<string, number[]>();
    closed.forEach((t) => { const k = key(t); if (!k) return; m.set(k, [...(m.get(k) || []), rValue(t) as number]); });
    return Array.from(m.entries()).filter(([, v]) => v.length >= 2).map(([k, v]) => ({ k, n: v.length, a: avg(v) as number }));
  };

  const setups = group((t) => t.setup).sort((x, y) => y.a - x.a);
  if (setups.length) {
    const best = setups[0];
    if (best.a > 0) out.push({ tone: 'g', text: <>הסטאפ הכי חזק: <b>{best.k}</b> · <span className="num">{rTxt(best.a)}</span> ב-{best.n} עסקאות</> });
    const worst = setups[setups.length - 1];
    if (setups.length > 1 && worst.a < 0) out.push({ tone: 'b', text: <>הסטאפ החלש: <b>{worst.k}</b> · <span className="num">{rTxt(worst.a)}</span> ב-{worst.n} עסקאות</> });
  }

  const emos = group((t) => t.emotion).sort((x, y) => x.a - y.a);
  if (emos.length && emos[0].a < 0) out.push({ tone: 'w', text: <>כשההרגשה היא <b>{emos[0].k}</b>: <span className="num">{rTxt(emos[0].a)}</span> בממוצע ({emos[0].n} עסקאות)</> });

  const dirs = group((t) => (t.direction === 'long' ? 'לונג' : 'שורט'));
  if (dirs.length === 2) {
    const [x, y] = dirs[0].a >= dirs[1].a ? [dirs[0], dirs[1]] : [dirs[1], dirs[0]];
    out.push({ tone: 'n', text: <>{x.k} <span className="num">{rTxt(x.a)}</span> מול {y.k} <span className="num">{rTxt(y.a)}</span></> });
  }

  // תוך-יומי: באיזו שעה (שעון ישראל) הכי טוב / הכי חלש
  const hours = group((t) => (t.trade_style === 'intraday' && t.entry_time ? `${t.entry_time.slice(0, 2)}:00` : null)).sort((x, y) => y.a - x.a);
  if (hours.length >= 2) {
    out.push({ tone: 'n', text: <>השעה הכי טובה: <b className="num">{hours[0].k}</b> <span className="num">{rTxt(hours[0].a)}</span> · הכי חלשה: <b className="num">{hours[hours.length - 1].k}</b> <span className="num">{rTxt(hours[hours.length - 1].a)}</span></> });
  }

  let streak = 0;
  for (const t of [...real].sort((a, b) => b.traded_at.localeCompare(a.traded_at))) {
    if (t.followed_plan) streak++; else break;
  }
  if (streak >= 3) out.push({ tone: 'g', text: <>רצף של <b>{streak}</b> עסקאות ברצף לפי התוכנית</> });

  return out.slice(0, 5);
}

// הפאנל המנטלי: לחץ ממוצע + מגמה, הדפוסים שחוזרים הכי הרבה, ואיך הם משפיעים על התוצאה
function MentalPanel({ trades }: { trades: MentoringTrade[] }) {
  const withStress = [...trades].filter((t) => t.stress_level).sort((a, b) => a.traded_at.localeCompare(b.traded_at) || a.created_at.localeCompare(b.created_at));
  const tagged = trades.filter((t) => (t.mental_tags || []).length > 0);
  if (!withStress.length && !tagged.length) return null;

  const avgStress = avg(withStress.map((t) => t.stress_level as number));
  let trend: number | null = null;
  if (withStress.length >= 6) {
    const half = Math.floor(withStress.length / 2);
    trend = (avg(withStress.slice(half).map((t) => t.stress_level as number)) as number) - (avg(withStress.slice(0, half).map((t) => t.stress_level as number)) as number);
  }

  const counts = MENTAL_TAGS.map((m) => ({ ...m, n: trades.filter((t) => (t.mental_tags || []).includes(m.label)).length })).filter((m) => m.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
  const maxN = Math.max(1, ...counts.map((c) => c.n));

  // השפעה על התוצאה: לחץ נמוך מול גבוה, ועם דפוס בעייתי מול בלי
  const closed = trades.filter((t) => !isOpenTrade(t) && rValue(t) != null);
  const notes: ReactNode[] = [];
  const calm = closed.filter((t) => (t.stress_level || 0) > 0 && (t.stress_level as number) <= 2).map((t) => rValue(t) as number);
  const tense = closed.filter((t) => (t.stress_level || 0) >= 4).map((t) => rValue(t) as number);
  if (calm.length >= 2 && tense.length >= 2) notes.push(<>רגוע: <b className="num">{rTxt(avg(calm))}</b> לעסקה · לחוץ: <b className="num">{rTxt(avg(tense))}</b></>);
  const withBad = closed.filter((t) => (t.mental_tags || []).some((m) => BAD_MENTAL.has(m))).map((t) => rValue(t) as number);
  const clean = closed.filter((t) => t.stress_level && !(t.mental_tags || []).some((m) => BAD_MENTAL.has(m))).map((t) => rValue(t) as number);
  if (withBad.length >= 2 && clean.length >= 2) notes.push(<>עסקאות נקיות: <b className="num">{rTxt(avg(clean))}</b> · עם דפוס לעבודה: <b className="num">{rTxt(avg(withBad))}</b></>);

  const lvl = avgStress == null ? 0 : Math.round(avgStress);
  return (
    <div className="mj-mental">
      <div className="mj-label">🧠 הצד המנטלי</div>
      {avgStress != null && (
        <div className="mj-stress">
          <span>לחץ ממוצע</span>
          <span className="mt-stress-bar">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= lvl ? `on s${lvl}` : ''} />)}</span>
          <b className="num">{avgStress.toFixed(1)}</b>
          <small>{STRESS_LABEL[lvl]}{trend != null && Math.abs(trend) >= 0.3 ? (trend < 0 ? ' · יורד ↓ 👏' : ' · עולה ↑') : ''}</small>
        </div>
      )}
      {counts.length > 0 && (
        <ul className="mj-tagbars">
          {counts.map((c) => (
            <li key={c.label} className={c.tone}>
              <span>{c.label}</span>
              <i style={{ width: `${Math.max(8, (c.n / maxN) * 100)}%` }} />
              <b className="num">{c.n}</b>
            </li>
          ))}
        </ul>
      )}
      {notes.map((n, i) => <div key={i} className="mj-sub mj-mental-note">{n}</div>)}
    </div>
  );
}

function EquityCurve({ trades }: { trades: MentoringTrade[] }) {
  const pts = trades
    .filter((t) => !isOpenTrade(t) && rValue(t) != null)
    .sort((a, b) => (a.closed_at || a.traded_at).localeCompare(b.closed_at || b.traded_at) || a.created_at.localeCompare(b.created_at));
  if (pts.length < 2) return null;
  let cum = 0;
  const vals = [0, ...pts.map((t) => (cum += rValue(t) as number))];
  const W = 320; const H = 90; const P = 6;
  const min = Math.min(0, ...vals); const max = Math.max(0, ...vals);
  const span = max - min || 1;
  const x = (i: number) => P + (i / (vals.length - 1)) * (W - P * 2);
  const y = (v: number) => H - P - ((v - min) / span) * (H - P * 2);
  const line = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0)},${y(0)} ${line} ${x(vals.length - 1)},${y(0)}`;
  const up = vals[vals.length - 1] >= 0;
  return (
    <div className="mj-curve">
      <div className="mj-curve-h"><span>R מצטבר</span><b className={`num ${up ? 'up' : 'down'}`}>{rTxt(vals[vals.length - 1])}</b></div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="mjArea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={up ? '#3DDC84' : '#FF5C5C'} stopOpacity=".28" />
            <stop offset="1" stopColor={up ? '#3DDC84' : '#FF5C5C'} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--border-hairline-strong)" strokeDasharray="3 4" />
        <polygon points={area} fill="url(#mjArea)" />
        <polyline points={line} fill="none" stroke={up ? 'var(--profit)' : 'var(--loss)'} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function TradeSheet({ trade, onClose, footer, riskLimit }: { trade: MentoringTrade; onClose: () => void; footer?: ReactNode; riskLimit?: number | null }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  const symbol = trade.instrument === 'STOCK' ? 'מניה' : trade.instrument;
  const open = isOpenTrade(trade);
  const tone = tradeTone(trade);
  // פורטל ל-body: ה-.wrap יוצר stacking context (z-index:1), ובלעדיו החלון נשאר מתחת לכפתורים הצפים
  return createPortal(
    <div className="mj-modal" role="dialog" aria-modal="true" aria-label={`עסקה ${symbol}`}>
      <div className="mj-backdrop" onClick={onClose} />
      <div className="mj-sheet">
        <div className="mj-sheet-head">
          <div>
            <div className="mj-sheet-title">
              <span className={`mj-side ${trade.direction}`}>{trade.direction === 'long' ? 'לונג' : 'שורט'}</span>
              <b className="num">{symbol}</b>
              {trade.is_example && <span className="mj-pill lv">דוגמה</span>}
            </div>
            <div className="mj-sub">{fmtDate(trade.traded_at)}{trade.closed_at && trade.closed_at !== trade.traded_at ? ` – ${fmtDate(trade.closed_at)}` : ''}{trade.setup ? ` · ${trade.setup}` : ''} · {trade.contracts} {['MNQ', 'NQ', 'MES', 'ES', 'MGC'].includes(trade.instrument) ? 'חוזים' : 'מניות'}</div>
          </div>
          <div className={`mj-sheet-res tone-${tone}`}>
            {open ? <b>פתוחה</b> : <><b className="num">{fmtUsd(trade.pnl_usd)}</b><span className="num">{fmtR(trade.r_multiple)}</span></>}
          </div>
          <button className="mj-close" onClick={onClose} aria-label="סגירה">✕</button>
        </div>
        <div className="mj-sheet-body">
          <TradeDetail trade={trade} footer={footer} riskLimit={riskLimit} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function JournalView({
  trades: rawTrades, newIds, onOpenTrade, renderFooter, top, riskLimit, goalMonthly, goalStartsOn, defaultStyle, onStyleChange, reviewMode,
}: {
  goalStartsOn?: string | null;
  trades: MentoringTrade[];
  defaultStyle?: TradeStyle;
  onStyleChange?: (s: TradeStyle) => void;
  reviewMode?: boolean;
  riskLimit?: number | null;
  goalMonthly?: number | null;
  newIds?: Set<string>;
  onOpenTrade?: (t: MentoringTrade) => void;
  renderFooter?: (t: MentoringTrade, close: () => void, next: (() => void) | null) => ReactNode;
  top?: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  // מחיר נוכחי לפוזיציות מניות פתוחות - נמשך כשהיומן נפתח
  const [live, setLive] = useState<Record<string, { price: number; at: string }>>({});
  const hasOpenStock = rawTrades.some((t) => isOpenTrade(t) && !FUT.includes(t.instrument) && !t.is_example);
  useEffect(() => {
    if (!hasOpenStock) return;
    let alive = true;
    fetch('/api/mentoring/prices').then((r) => r.json()).then((j) => { if (alive && j?.prices) setLive(j.prices); }).catch(() => {});
    return () => { alive = false; };
  }, [hasOpenStock]);
  const allTrades = useMemo(() => rawTrades.map((t) => (live[t.id] ? { ...t, current_price: live[t.id].price, current_price_updated_at: live[t.id].at } : t)), [rawTrades, live]);
  const styleCount = (st: TradeStyle) => allTrades.filter((t) => (t.trade_style || 'swing') === st).length;
  // סווינג ותוך-יומי הם שני משחקים שונים - כל אחד עם הנתונים, העקומה והתובנות שלו
  const [style, setStyleState] = useState<TradeStyle>(() => {
    const d = defaultStyle || 'swing';
    if (styleCount(d) === 0) { const other: TradeStyle = d === 'swing' ? 'intraday' : 'swing'; if (styleCount(other) > 0) return other; }
    return d;
  });
  function setStyle(st: TradeStyle) { setStyleState(st); setFilter('all'); onStyleChange?.(st); }
  useEffect(() => { onStyleChange?.(style); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const trades = useMemo(() => allTrades.filter((t) => (t.trade_style || 'swing') === style), [allTrades, style]);
  const allReal = useMemo(() => allTrades.filter((t) => !t.is_example), [allTrades]);

  const real = useMemo(() => trades.filter((t) => !t.is_example), [trades]);
  const stats = useMemo(() => journalStats(trades), [trades]);
  const totalR = useMemo(() => real.reduce((s, t) => s + (rValue(t) || 0), 0), [real]);
  const insights = useMemo(() => buildInsights(real), [real]);
  const pendingCount = real.filter((t) => !t.reviewed_at).length;
  // התקדמות החודש מול המטרה - לפי עסקאות שנסגרו החודש
  const monthKey = new Date().toISOString().slice(0, 7);
  const monthNet = Math.round(allReal.filter((t) => !isOpenTrade(t) && (t.closed_at || t.traded_at).startsWith(monthKey)).reduce((s, t) => s + (t.pnl_usd || 0), 0));
  const goalPct = goalMonthly ? Math.max(0, Math.min(100, Math.round((monthNet / goalMonthly) * 100))) : 0;
  const overRiskCount = riskLimit ? allReal.filter((t) => isOverRisk(t, riskLimit)).length : 0;
  const openCount = trades.filter((t) => isOpenTrade(t)).length;

  const counts: Record<Filter, number> = {
    all: trades.length,
    new: trades.filter((t) => !!newIds?.has(t.id)).length,
    pending: trades.filter((t) => !t.reviewed_at).length,
    open: openCount,
    win: trades.filter((t) => (t.pnl_usd || 0) > 0).length,
    loss: trades.filter((t) => (t.pnl_usd || 0) < 0).length,
  };
  const FILTERS: [Filter, string][] = [['all', 'הכל'], ['new', 'משוב חדש'], ['pending', 'ממתינות לניתוח'], ['open', 'פתוחות'], ['win', 'רווח'], ['loss', 'הפסד']];

  const visible = trades.filter((t) => {
    switch (filter) {
      case 'new': return !!newIds?.has(t.id);
      case 'pending': return !t.reviewed_at;
      case 'open': return isOpenTrade(t);
      case 'win': return (t.pnl_usd || 0) > 0;
      case 'loss': return (t.pnl_usd || 0) < 0;
      default: return true;
    }
  });

  const openList = style === 'swing' && filter === 'all' ? trades.filter((t) => isOpenTrade(t)) : [];
  const openPnl = openList.reduce((s, t) => s + (t.current_price != null && t.entry_price != null ? (Number(t.current_price) - t.entry_price) * (t.direction === 'long' ? 1 : -1) * (t.contracts || 1) * pointValue(t.instrument) : 0), 0);
  const openRisk = Math.round(openList.reduce((s, t) => s + (t.entry_price != null && t.stop_price != null ? Math.abs(t.entry_price - t.stop_price) * (t.contracts || 1) * pointValue(t.instrument) : 0), 0));
  const groups = useMemo(() => {
    const m = new Map<string, MentoringTrade[]>();
    [...visible].filter((t) => !(style === 'swing' && filter === 'all' && isOpenTrade(t))).sort((a, b) => b.traded_at.localeCompare(a.traded_at) || b.created_at.localeCompare(a.created_at))
      .forEach((t) => { const k = t.traded_at.slice(0, 7); m.set(k, [...(m.get(k) || []), t]); });
    return Array.from(m.entries());
  }, [visible, style, filter]);

  const openTrade = trades.find((t) => t.id === openId) || null;

  function open(t: MentoringTrade) {
    setOpenId(t.id);
    onOpenTrade?.(t);
  }

  // תור ניתוח: הממתינה הבאה באותו סגנון, מהישנה לחדשה
  const pendingQueue = [...trades].filter((t) => !t.reviewed_at && !t.is_example).sort((a, b) => a.created_at.localeCompare(b.created_at));
  function nextAfter(id: string): (() => void) | null {
    const rest = pendingQueue.filter((t) => t.id !== id);
    return rest.length ? () => open(rest[0]) : null;
  }

  function row(t: MentoringTrade) {
    const tone = tradeTone(t);
    const isNew = !!newIds?.has(t.id);
    const verdict = t.coach_verdict ? VERDICT_META[t.coach_verdict] : null;
    const symbol = t.instrument === 'STOCK' ? 'מניה' : t.instrument;
    const badTags = (t.mental_tags || []).filter((m) => BAD_MENTAL.has(m));
    return (
      <button key={t.id} className={`mj-row tone-${tone}${isNew ? ' new' : ''}`} onClick={() => open(t)}>
        <span className="mj-date num">{fmtDate(t.traded_at)}</span>
        <span className={`mj-side ${t.direction}`}>{t.direction === 'long' ? 'L' : 'S'}</span>
        <span className="mj-main">
          <span className="mj-sym num">{symbol}{t.entry_time ? <small className="mj-time">{t.entry_time.slice(0, 5)}</small> : null}</span>
          <span className="mj-prices num">{px(t.entry_price)} → {isOpenTrade(t) ? px(t.current_price) : px(t.exit_price)}<span> · סטופ {px(t.stop_price)}</span></span>
          <span className="mj-meta">
            {t.setup && <span>{t.setup}</span>}
            {t.followed_plan === false && <span className="bad">מחוץ לתוכנית</span>}
            {isOverRisk(t, riskLimit) && <span className="risk">סיכון חורג</span>}
            {(t.stress_level || 0) >= 4 && <span className="warn">לחץ {t.stress_level}/5</span>}
            {badTags.length > 0 && <span className="warn">🧠 {badTags[0]}{badTags.length > 1 ? ` +${badTags.length - 1}` : ''}</span>}
            {t.is_example && <span className="lv">דוגמה</span>}
          </span>
          {t.coach_comment && <span className="mj-row-coach">💬 שירן: {t.coach_comment}</span>}
        </span>
        <span className="mj-status" title={verdict ? verdict.label : t.reviewed_at ? 'נבדקה' : 'ממתינה לניתוח'}>
          {isNew ? <i className="mj-newdot" aria-label="משוב חדש" /> : null}
          {verdict ? verdict.icon : t.reviewed_at ? '💬' : '⏳'}
        </span>
        <span className="mj-res">
          {isOpenTrade(t) ? <b className="open">פתוחה</b> : <><b className="num">{fmtUsd(t.pnl_usd)}</b><small className="num">{fmtR(t.r_multiple)}</small></>}
        </span>
      </button>
    );
  }

  return (
    <div className="mj">
      <div className="mj-style" role="tablist" aria-label="סוג מסחר">
        {(['swing', 'intraday'] as TradeStyle[]).map((st) => {
          const pend = allTrades.filter((t) => (t.trade_style || 'swing') === st && !t.reviewed_at && !t.is_example).length;
          return (
            <button key={st} role="tab" aria-selected={style === st} className={style === st ? 'on' : ''} onClick={() => setStyle(st)}>
              {st === 'swing' ? '🌙' : '⚡'} {STYLE_LABEL[st]}
              <span className="num">{styleCount(st)}</span>
              {reviewMode && pend > 0 && <i className="mj-pend">{pend}</i>}
            </button>
          );
        })}
      </div>

      {trades.length === 0 ? (
        <>
          {top}
          <div className="mt-empty">{style === 'swing' ? 'עוד אין עסקאות סווינג ביומן.' : 'עוד אין עסקאות תוך יומי ביומן.'}<br />כל עסקה שנכנסת - הנתונים והתובנות כאן מתעדכנים לבד.</div>
        </>
      ) : (<>
      <div className="mj-hero">
        <div className="mj-hero-main">
          <span>רווח נטו</span>
          <b className={`num ${stats.net > 0 ? 'up' : stats.net < 0 ? 'down' : ''}`}>{real.some((t) => !isOpenTrade(t)) ? fmtUsd(stats.net) : '—'}</b>
          <small>{stats.count} עסקאות {STYLE_LABEL[style]} · {rTxt(real.length ? totalR : null)}</small>
        </div>
        <div><span>הצלחה</span><b className="num">{stats.winRate == null ? '—' : `${stats.winRate}%`}</b></div>
        <div><span>ממוצע לעסקה</span><b className="num">{rTxt(stats.avgR)}</b></div>
        <div><span>לפי התוכנית</span><b className={`num ${(stats.planPct ?? 0) >= 80 ? 'up' : ''}`}>{stats.planPct == null ? '—' : `${stats.planPct}%`}</b></div>
      </div>

      {goalMonthly && goalStartsOn && monthKey < goalStartsOn.slice(0, 7) ? (
        <div className="mj-goal">
          <div className="mj-goal-top">
            <span>🎯 המטרה החודשית <b className="num">${goalMonthly.toLocaleString('en-US')}</b> מתחילה ב{MONTHS[parseInt(goalStartsOn.slice(5, 7), 10) - 1]} {goalStartsOn.slice(0, 4)}</span>
            <span className="mj-sub">עד אז - שלב הלמידה: תהליך, משמעת וסיכון קבוע</span>
          </div>
          {overRiskCount > 0 && <div className="mj-sub" style={{ marginTop: 8, color: 'var(--loss)' }}>⚠️ {overRiskCount} {overRiskCount === 1 ? 'עסקה חרגה' : 'עסקאות חרגו'} מהסיכון של ${riskLimit} לעסקה</div>}
        </div>
      ) : goalMonthly ? (
        <div className="mj-goal">
          <div className="mj-goal-top">
            <span>המטרה החודשית · {MONTHS[new Date().getMonth()]} · סווינג + תוך יומי</span>
            <span><b className={`num ${monthNet > 0 ? 'up' : monthNet < 0 ? 'down' : ''}`}>{fmtUsd(monthNet)}</b> מתוך <span className="num">${goalMonthly.toLocaleString('en-US')}</span></span>
          </div>
          <div className="mj-goal-bar" role="progressbar" aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${goalPct}%` }} /></div>
          {overRiskCount > 0 && <div className="mj-sub" style={{ marginTop: 8, color: 'var(--loss)' }}>⚠️ {overRiskCount} {overRiskCount === 1 ? 'עסקה חרגה' : 'עסקאות חרגו'} מהסיכון של ${riskLimit} לעסקה</div>}
        </div>
      ) : null}

      <div className="mj-analytics">
        <EquityCurve trades={real} />
        <div className="mj-insights">
          <div className="mj-label">תובנות</div>
          {insights.length ? (
            <ul>{insights.map((i, k) => <li key={k} className={i.tone}><span>{i.text}</span></li>)}</ul>
          ) : (
            <p className="mj-sub">התובנות מתחילות להופיע אחרי 3 עסקאות סגורות ב{STYLE_LABEL[style]}.</p>
          )}
        </div>
        <MentalPanel trades={real} />
      </div>

      {reviewMode && pendingQueue.length > 0 && (
        <button className="mj-review-go" onClick={() => open(pendingQueue[0])}>
          ▶ להתחיל לנתח · <b className="num">{pendingQueue.length}</b> {pendingQueue.length === 1 ? 'עסקה ממתינה' : 'עסקאות ממתינות'} ב{STYLE_LABEL[style]}
        </button>
      )}

      {top}

      {trades.length > 0 && (
        <div className="mj-filters" role="tablist" aria-label="סינון עסקאות">
          {FILTERS.filter(([k]) => k === 'all' || counts[k] > 0).map(([k, label]) => (
            <button key={k} className={`mj-chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)} aria-pressed={filter === k}>
              {label}<span className="num">{counts[k]}</span>
            </button>
          ))}
          {pendingCount > 0 && filter === 'all' && <span className="mj-sub" style={{ marginInlineStart: 'auto' }}>⏳ {pendingCount} ממתינות לניתוח</span>}
        </div>
      )}

      {openList.length > 0 && (() => {
        const priced = openList.filter((t) => t.current_price != null && t.entry_price);
        const pctOf = (t: MentoringTrade) => ((Number(t.current_price) - (t.entry_price as number)) / (t.entry_price as number)) * 100 * (t.direction === 'long' ? 1 : -1);
        const win = priced.filter((t) => pctOf(t) >= 0).length;
        const lose = priced.length - win;
        const n = openList.length;
        return (
          <section className="mj-open">
            <div className="tpc-summary">
              <div className="tpc-ring-wrap">
                <svg width="78" height="78" viewBox="0 0 78 78">
                  <circle cx="39" cy="39" r="32" fill="none" stroke="var(--border-hairline-strong)" strokeWidth="9" />
                  {n > 0 && (
                    <>
                      <circle cx="39" cy="39" r="32" fill="none" stroke="var(--profit)" strokeWidth="9" strokeDasharray={`${(win / n) * 201} 201`} strokeLinecap="round" />
                      <circle cx="39" cy="39" r="32" fill="none" stroke="var(--loss)" strokeWidth="9" strokeDasharray={`${(lose / n) * 201} 201`} strokeDashoffset={`-${(win / n) * 201}`} strokeLinecap="round" />
                    </>
                  )}
                </svg>
                <div className="tpc-ring-center"><b>{n}</b><span>עסקאות<br />פתוחות</span></div>
              </div>
              <div className="tpc-legend">
                <div className="tpc-legend-row"><span className="tpc-legend-dot" style={{ background: 'var(--profit)' }}></span><b>{win}</b> ברווח</div>
                <div className="tpc-legend-row"><span className="tpc-legend-dot" style={{ background: 'var(--loss)' }}></span><b>{lose}</b> בהפסד</div>
              </div>
              <div className="tpc-summary-div"></div>
              <div className="tpc-summary-right">
                <div className="lbl">רווח/הפסד פתוח</div>
                <div className="pct" dir="ltr" style={{ color: openPnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{priced.length ? fmtUsd(Math.round(openPnl)) : '—'}</div>
                <div className="lbl" style={{ marginTop: 6 }}>סיכון פתוח כולל ${openRisk.toLocaleString('en-US')}</div>
              </div>
            </div>
            <div className="tpc-list">{openList.map((t) => <OpenPosition key={t.id} t={t} isNew={!!newIds?.has(t.id)} onOpen={() => open(t)} />)}</div>
          </section>
        );
      })()}

      {groups.map(([month, list]) => {
        const [y, m] = month.split('-');
        const monthReal = list.filter((t) => !t.is_example);
        const net = monthReal.reduce((s, t) => s + (t.pnl_usd || 0), 0);
        return (
          <section key={month} className="mj-month">
            <div className="mj-month-h">
              <b>{MONTHS[parseInt(m, 10) - 1]} {y}</b>
              <span className="mj-sub">{list.length} עסקאות</span>
              {monthReal.length > 0 && <b className={`num ${net > 0 ? 'up' : net < 0 ? 'down' : ''}`} style={{ marginInlineStart: 'auto' }}>{fmtUsd(Math.round(net))}</b>}
            </div>
            <div className="mj-rows">
              {list.map(row)}
            </div>
          </section>
        );
      })}

      {trades.length > 0 && visible.length === 0 && <div className="mt-empty">אין עסקאות בסינון הזה.</div>}
      </>)}

      {openTrade && <TradeSheet trade={openTrade} riskLimit={riskLimit} onClose={() => setOpenId(null)} footer={renderFooter?.(openTrade, () => setOpenId(null), nextAfter(openTrade.id))} />}
    </div>
  );
}
