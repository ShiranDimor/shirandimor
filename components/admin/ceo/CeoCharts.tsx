'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// לוח המנכ"לית - חלק הגרפים (שירן, 3.12: "פחות מילים, יותר גרפים ותרשימים").
// גרפים ב-SVG פשוט (בלי ספריה), נתונים אמיתיים מ-/api/admin/ceo-metrics.

type Goal = { key: string; label: string; target: number; unit: string; direction: 'up' | 'down'; current: number | null };
type Metrics = {
  kpi: { mrr: number | null; mrrPrev: number | null; paying: number | null; trials: number | null; active: number; churnPct: number | null; left30: number; joinsMonth: number; leads7: number; leadsPrev7: number; reachPct: number | null };
  goals: Goal[];
  lists?: Record<string, { id?: string; name: string; sub: string }[]>;
  mrrSeries: { label: string; value: number }[];
  subsDaily: { label: string; value: number }[];
  weekly: { label: string; joins: number; leaves: number }[];
  leadsDaily: { label: string; plan: number; live: number; pay: number; mentoring: number; alerts: number }[];
  funnel: { label: string; value: number }[];
  traffic?: Traffic | null;
  agents: { key: string; name: string; lastRan: string | null; summary: string | null; state: 'ok' | 'warn' | 'late' | 'error' | 'idle' }[];
};

type Traffic = { daily: { d: string; visitors: number; views: number }[]; today: number; week: number; prevWeek: number; sources: { src: string; n: number }[]; pages: { path: string; n: number }[]; subscribePage: number; homeWeek: number; devices: Record<string, number>; since: string | null };
const PAGE_NAMES: Record<string, string> = { '/': 'דף הבית', '/subscribe': 'דף ההרשמה', '/lives': 'לייבים', '/path': 'מסלול הסוחר', '/alerts': 'התראות', '/portfolio': 'התיק', '/lessons': 'שיעורים', '/mentoring': 'ליווי אישי', '/ad': 'דף המודעה', '/trading-plan': 'תוכנית מסחר', '/business': 'הרצאות לארגונים', '/login': 'כניסה' };
const pageName = (p: string) => PAGE_NAMES[p] || (p.startsWith('/path/') ? 'מסלול הסוחר - תחנה' : p.startsWith('/lessons/') ? 'שיעור' : p);
const srcName = (s: string) => s === 'ישיר' ? 'ישיר / לא ידוע' : s === 'ig' || s.startsWith('ig_') ? 'אינסטגרם' : s === 'fb' || s.startsWith('fb_') ? 'פייסבוק' : s.startsWith('meta_') ? 'מודעות מטא' : s === 'google' ? 'גוגל' : s === 'whatsapp' || s.startsWith('wa') ? 'ווטסאפ' : s === 'dm' ? 'הודעה פרטית' : s;
function groupBy(rows: { k: string; n: number }[]) { const m = new Map<string, number>(); rows.forEach((r) => m.set(r.k, (m.get(r.k) || 0) + r.n)); return [...m.entries()].sort((a, b) => b[1] - a[1]); }

const C = { pink: '#E0186A', blue: '#2563EB', green: '#15803D', orange: '#D97706', gray: '#9CA3AF', grid: 'rgba(17,24,39,0.07)' };
const fmt = (n: number) => n.toLocaleString('he-IL');

function Card({ title, sub, children, span = 1 }: { title: string; sub?: string; children: React.ReactNode; span?: number }) {
  return (
    <div style={{ gridColumn: `span ${span}`, background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '16px 18px', minWidth: 0 }} className="ceoChartCard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px', gap: '8px' }}>
        <div style={{ fontSize: '14px', fontWeight: 700 }}>{title}</div>
        {sub && <div style={{ fontSize: '11.5px', color: ceo.textTertiary }}>{sub}</div>}
      </div>
      {children}
    </div>
  );
}

// יעד: מצב לפי כיוון (למעלה טוב / למטה טוב)
function goalState(g: Goal) {
  if (g.current === null) return { pct: 0, color: C.gray, ok: null as boolean | null };
  const ok = g.direction === 'down' ? g.current <= g.target : g.current >= g.target;
  const pct = g.direction === 'down' ? (g.current <= 0 ? 100 : Math.min(100, (g.target / g.current) * 100)) : Math.min(100, (g.current / g.target) * 100);
  return { pct, color: ok ? C.green : pct >= 60 ? C.orange : C.pink, ok };
}

function GoalTile({ g, onClick, active, trials }: { g: Goal; onClick?: () => void; active?: boolean; trials?: number | null }) {
  const s = goalState(g);
  // כרטיס המנויים: כל המנויים (גם בחודש ₪1 - שירן 4.12: "מבחינתי הוא גם מנוי"), והפס מול היעד לפי המשלמים המלאים
  const isSubs = g.key === 'paying' && g.current !== null && trials != null;
  const val = isSubs ? fmt((g.current as number) + (trials as number)) : g.current === null ? '—' : `${g.unit === '₪' ? '₪' : ''}${fmt(g.current)}${g.unit === '%' ? '%' : ''}`;
  const tgt = `${g.unit === '₪' ? '₪' : ''}${fmt(g.target)}${g.unit === '%' ? '%' : ''}`;
  return (
    <div onClick={onClick} role={onClick ? 'button' : undefined} title={onClick ? (TILE_LINKS[g.key] && g.key !== 'paying' ? 'לחיצה - לפירוט' : 'לחיצה - לראות את השמות') : undefined}
      style={{ background: ceo.surface, border: `1px solid ${active ? ceo.accent : ceo.border}`, borderRadius: '14px', padding: '14px 16px', cursor: onClick ? 'pointer' : 'default' }}>
      <div style={{ fontSize: '12px', color: ceo.textSecondary, fontWeight: 600, marginBottom: '6px' }}>{isSubs ? 'מנויים' : g.label}{onClick ? <span style={{ color: ceo.textTertiary, fontWeight: 400 }}> · {TILE_LINKS[g.key] ? 'פירוט' : 'שמות'}</span> : null}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px 8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '26px', fontWeight: 800, color: ceo.textPrimary, lineHeight: 1 }}>{val}</span>
        <span style={{ fontSize: '11.5px', color: ceo.textTertiary, whiteSpace: 'nowrap' }}>{isSubs ? `יעד ${tgt} משלמים` : `יעד ${g.direction === 'down' ? 'עד ' : ''}${tgt}`}</span>
      </div>
      {isSubs && <div style={{ fontSize: '11.5px', color: ceo.textSecondary, marginTop: '4px' }}>{fmt(g.current as number)} משלמים ₪400 · {fmt(trials as number)} בחודש ₪1</div>}
      <div title={g.current === null ? 'אין עדיין מקור נתונים' : `${Math.round(s.pct)}% מהיעד`} style={{ height: '7px', background: ceo.surfaceRaised, borderRadius: '4px', marginTop: '10px', overflow: 'hidden' }}>
        <div style={{ width: `${s.pct}%`, height: '100%', background: s.color, borderRadius: '4px' }} />
      </div>
    </div>
  );
}

// עמודות - סדרה אחת או כמה (מקובצות או מוערמות)
function Bars({ data, series, stacked = false, height = 170, money = false }: { data: Record<string, any>[]; series: { key: string; label: string; color: string }[]; stacked?: boolean; height?: number; money?: boolean }) {
  const W = 600, H = height, padB = 22, padT = 16;
  const totals = data.map((d) => (stacked ? series.reduce((s, x) => s + (d[x.key] || 0), 0) : Math.max(...series.map((x) => d[x.key] || 0))));
  const max = Math.max(1, ...totals);
  const slot = W / data.length;
  const groupW = slot * 0.62;
  const barW = stacked ? groupW : groupW / series.length;
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / max);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} direction="ltr">
        {[0.5, 1].map((f) => <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} stroke={C.grid} />)}
        <line x1={0} x2={W} y1={H - padB} y2={H - padB} stroke={ceo.borderStrong} />
        {data.map((d, i) => {
          const x0 = i * slot + (slot - groupW) / 2;
          let acc = 0;
          return (
            <g key={i}>
              {series.map((s, j) => {
                const v = d[s.key] || 0;
                const top = stacked ? y(acc + v) : y(v);
                const bottom = stacked ? y(acc) : H - padB;
                const x = stacked ? x0 : x0 + j * barW;
                acc += v;
                if (v <= 0) return null;
                return (
                  <rect key={s.key} x={x + 1} y={top} width={Math.max(2, barW - 2)} height={Math.max(1, bottom - top - (stacked ? 1 : 0))} rx={3} fill={s.color}>
                    <title>{`${d.label} · ${s.label}: ${money ? '₪' : ''}${fmt(v)}`}</title>
                  </rect>
                );
              })}
              {(data.length <= 10 || i % 2 === 0) && <text x={i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize="11" fill={ceo.textTertiary}>{d.label}</text>}
              {!stacked && series.length === 1 && d[series[0].key] > 0 && data.length <= 10 && (
                <text x={i * slot + slot / 2} y={y(d[series[0].key]) - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={ceo.textSecondary}>{money ? `₪${fmt(Math.round(d[series[0].key] / 100) / 10)}k` : fmt(d[series[0].key])}</text>
              )}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '6px' }}>
          {series.map((s) => <span key={s.key} style={{ fontSize: '11.5px', color: ceo.textSecondary, display: 'inline-flex', alignItems: 'center', gap: '5px' }}><i style={{ width: 9, height: 9, borderRadius: 2, background: s.color, display: 'inline-block' }} />{s.label}</span>)}
        </div>
      )}
    </div>
  );
}

function Line({ data, color, height = 170 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const W = 600, H = height, padB = 22, padT = 18;
  const vals = data.map((d) => d.value);
  const min = Math.max(0, Math.min(...vals) - 3), max = Math.max(...vals) + 2;
  const x = (i: number) => (i / Math.max(1, data.length - 1)) * (W - 30) + 15;
  const y = (v: number) => padT + (H - padB - padT) * (1 - (v - min) / Math.max(1, max - min));
  const pts = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ');
  const last = data[data.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} direction="ltr">
      {[min, (min + max) / 2, max].map((v, i) => <g key={i}><line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke={C.grid} /><text x={2} y={y(v) - 3} fontSize="10" fill={ceo.textTertiary}>{Math.round(v)}</text></g>)}
      <polygon points={`${x(0)},${H - padB} ${pts} ${x(data.length - 1)},${H - padB}`} fill={color} opacity={0.08} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
      {data.map((d, i) => <circle key={i} cx={x(i)} cy={y(d.value)} r={6} fill="transparent"><title>{`${d.label}: ${d.value}`}</title></circle>)}
      {last && <><circle cx={x(data.length - 1)} cy={y(last.value)} r={4} fill={color} /><text x={x(data.length - 1) - 6} y={y(last.value) - 8} textAnchor="end" fontSize="12" fontWeight="800" fill={ceo.textPrimary}>{last.value}</text></>}
      {data.map((d, i) => (i % 7 === 0 || i === data.length - 1) && <text key={`l${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill={ceo.textTertiary}>{d.label}</text>)}
    </svg>
  );
}

function Funnel({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div style={{ display: 'grid', gap: '10px', marginTop: '4px' }}>
      {data.map((d, i) => {
        const prev = i > 0 ? data[i - 1].value : null;
        const conv = prev ? Math.round((d.value / prev) * 100) : null;
        return (
          <div key={d.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', marginBottom: '4px' }}>
              <span style={{ fontWeight: 600 }}>{d.label}</span>
              <span style={{ color: ceo.textSecondary }}><b style={{ color: ceo.textPrimary }}>{fmt(d.value)}</b>{conv !== null ? ` · ${conv}% מהשלב הקודם` : ''}</span>
            </div>
            <div style={{ height: '14px', background: ceo.surfaceRaised, borderRadius: '7px', overflow: 'hidden' }}>
              <div style={{ width: `${Math.max(2, (d.value / max) * 100)}%`, height: '100%', background: [C.blue, C.orange, C.green][i] || C.pink, borderRadius: '7px' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Delta({ now, prev, suffix = '' }: { now: number | null; prev: number | null; suffix?: string }) {
  if (now === null || prev === null || prev === 0) return null;
  const d = now - prev;
  if (d === 0) return <span style={{ color: ceo.textTertiary }}>ללא שינוי</span>;
  return <span style={{ color: d > 0 ? C.green : C.pink, fontWeight: 700 }}>{d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}{suffix}</span>;
}

// כרטיס בלי רשימת שמות - לחיצה מובילה לעמוד שבו רואים את הפירוט (שירן 4.12: "להגיע לאן שצריך")
const TILE_LINKS: Record<string, string> = { mrr: '/admin/subscribers', reach: '/admin/push-subscriptions', lead_push: '/admin/push-subscriptions', channel_followers: '/admin/channel', leads_week: 'https://shirandimor-company.monday.com/boards/1815901970' };

// only = אילו יעדים להציג (בסדר הזה); tilesOnly = בלי הגרפים (כרטיס "היום שלך" בראש הלוח, שירן 6.12: 3-4 מספרים בלבד)
export default function CeoCharts({ only, tilesOnly = false }: { only?: string[]; tilesOnly?: boolean } = {}) {
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch('/api/admin/ceo-metrics', { headers: { Authorization: `Bearer ${session?.access_token}` } }).catch(() => null);
      if (!r || !r.ok) { setErr(true); return; }
      setM(await r.json());
    })();
  }, []);

  if (err) return <p style={{ fontSize: '13px', color: ceo.danger }}>לא הצלחנו לטעון את הנתונים לגרפים.</p>;
  if (!m) return <div style={{ height: '320px', borderRadius: '14px', background: ceo.surfaceRaised, marginBottom: '22px' }} />;

  const goalOrder = only || ['mrr', 'paying', 'trials_month', 'churn', 'leads_week', 'reach'];
  const goals = goalOrder.map((k) => m.goals.find((g) => g.key === k)).filter(Boolean) as Goal[];
  const agentDot = { ok: C.green, warn: '#CA8A04', late: C.orange, error: C.pink, idle: C.gray } as const;

  return (
    <div style={{ marginBottom: tilesOnly ? 0 : '22px' }}>
      <style>{`
        .ceoGoals.g${goals.length} { display: grid; grid-template-columns: repeat(${goals.length}, 1fr); gap: 12px; margin-bottom: 14px; }
        .ceoCharts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
        @media (max-width: 1200px) { .ceoGoals.g${goals.length} { grid-template-columns: repeat(${goals.length % 3 === 0 ? 3 : 2}, 1fr); } .ceoCharts { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 700px) { .ceoGoals.g${goals.length} { grid-template-columns: repeat(2, 1fr); } .ceoCharts { grid-template-columns: 1fr; } .ceoChartCard { grid-column: span 1 !important; } }
      `}</style>

      <div className={`ceoGoals g${goals.length}`}>{goals.map((g) => <GoalTile key={g.key} g={g} trials={m.kpi.trials} active={open === g.key} onClick={m.lists?.[g.key] ? () => setOpen(open === g.key ? null : g.key) : TILE_LINKS[g.key] ? () => { const u = TILE_LINKS[g.key]; if (u.startsWith('http')) window.open(u, '_blank', 'noopener'); else window.location.href = u; } : undefined} />)}</div>
      {open && m.lists?.[open] && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.accent}`, borderRadius: '14px', padding: '14px 16px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <strong style={{ fontSize: '13px' }}>{open === 'paying' ? 'מנויים בחודש ₪1 - ומתי החיוב הראשון' : goals.find((g) => g.key === open)?.label}</strong>
            <button type="button" onClick={() => setOpen(null)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, cursor: 'pointer', fontSize: '12px' }}>סגירה</button>
          </div>
          {m.lists[open].length === 0
            ? <div style={{ fontSize: '12.5px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה</div>
            : <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>{m.lists[open].map((p, i) => (
                <a key={i} href={p.id ? `/admin/subscribers/${p.id}` : undefined} title={p.id ? 'לכרטיס המנוי' : undefined} style={{ background: ceo.surfaceRaised, borderRadius: '10px', padding: '7px 11px', fontSize: '12.5px', color: ceo.textPrimary, textDecoration: 'none', cursor: p.id ? 'pointer' : 'default' }}><b style={{ color: p.id ? ceo.accent : undefined }}>{p.name}</b> <span style={{ color: ceo.textTertiary }}>{p.sub}</span></a>
              ))}</div>}
        </div>
      )}

      {/* הגרפים - מקופלים כברירת מחדל: היעדים למעלה הם תמונת המצב, הגרפים למי שרוצה להעמיק (שירן 4.12: פחות רעש) */}
      {!tilesOnly && <details>
        <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: ceo.textSecondary, padding: '4px 2px 10px' }}>גרפים ומגמות · הכנסה, מנויים, לידים, משפך והצוות</summary>
      <div className="ceoCharts">
        <Card title="הכנסה חודשית" sub={m.kpi.mrr !== null ? undefined : 'אין נתונים'}>
          <div style={{ fontSize: '12px', marginBottom: '4px' }}><Delta now={m.kpi.mrr} prev={m.kpi.mrrPrev} suffix=" ₪ מהחודש הקודם" /></div>
          <Bars data={m.mrrSeries} series={[{ key: 'value', label: 'הכנסה', color: C.pink }]} money />
        </Card>
        <Card title="מנויים פעילים" sub="45 יום">
          <div style={{ fontSize: '12px', marginBottom: '4px', color: ceo.textSecondary }}>מתוכם {m.kpi.trials ?? '—'} בחודש ₪1</div>
          <Line data={m.subsDaily} color={C.blue} />
        </Card>
        <Card title="הצטרפו מול עזבו" sub="לפי שבוע">
          <Bars data={m.weekly} series={[{ key: 'joins', label: 'הצטרפו', color: C.green }, { key: 'leaves', label: 'עזבו', color: C.pink }]} />
        </Card>
        <Card title="לידים מהאתר" sub="14 יום">
          <div style={{ fontSize: '12px', marginBottom: '4px' }}><Delta now={m.kpi.leads7} prev={m.kpi.leadsPrev7} suffix=" מהשבוע הקודם" /></div>
          <Bars data={m.leadsDaily} stacked series={[{ key: 'pay', label: 'התחילו תשלום', color: C.pink }, { key: 'plan', label: 'תוכנית מסחר', color: C.blue }, { key: 'live', label: 'נרשמו ללייב', color: C.orange }, { key: 'mentoring', label: 'ליווי אישי', color: C.green }, { key: 'alerts', label: 'התראות במייל', color: '#2563EB' }]} />
        </Card>
        <Card title="מבקרים באתר" sub="14 יום · בלי מנויים">
          {!m.traffic?.since ? <div style={{ fontSize: '13px', color: ceo.textSecondary }}>אין עדיין נתונים להצגה - המדידה התחילה ב-10.12</div> : (() => {
            const t = m.traffic!;
            const dev = t.devices || {}; const devTot = Object.values(dev).reduce((a, b) => a + b, 0) || 1;
            return (<>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'baseline', marginBottom: '4px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '22px', fontWeight: 800 }}>{fmt(t.today)}</span><span style={{ fontSize: '12px', color: ceo.textSecondary }}>היום</span>
                <span style={{ fontSize: '22px', fontWeight: 800 }}>{fmt(t.week)}</span><span style={{ fontSize: '12px', color: ceo.textSecondary }}>ב-7 ימים</span>
              </div>
              {t.prevWeek > 0 && <div style={{ fontSize: '12px', marginBottom: '4px' }}><Delta now={t.week} prev={t.prevWeek} suffix=" מהשבוע הקודם" /></div>}
              <Line data={t.daily.map((x) => ({ label: `${Number(x.d.slice(8, 10))}.${Number(x.d.slice(5, 7))}`, value: x.visitors }))} color={C.blue} height={120} />
              <div style={{ fontSize: '12px', fontWeight: 700, margin: '10px 0 4px' }}>מאיפה הגיעו (7 ימים)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {groupBy(t.sources.map((x) => ({ k: srcName(x.src), n: x.n }))).map(([k, n]) => <span key={k} style={{ fontSize: '12px', background: ceo.bg, border: `1px solid ${ceo.border}`, borderRadius: '999px', padding: '3px 10px' }}>{k} · {fmt(n)}</span>)}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 700, margin: '10px 0 4px' }}>העמודים שהכי נכנסים אליהם</div>
              {groupBy(t.pages.map((x) => ({ k: pageName(x.path), n: x.n }))).slice(0, 6).map(([k, n]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', padding: '2px 0' }}><span>{k}</span><b>{fmt(n)}</b></div>)}
              <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginTop: '8px' }}>
                נייד {Math.round((((dev.iphone || 0) + (dev.android || 0)) / devTot) * 100)}% · לחיצות מ"השבוע אצלנו" בדף הבית: {fmt(t.homeWeek)}
              </div>
            </>);
          })()}
        </Card>
        <Card title="המשפך השבוע" sub="7 ימים">
          <Funnel data={m.funnel} />
        </Card>
        <Card title="הסוכנים" sub="מי רץ בזמן">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
            {m.agents.map((a) => (
              <div key={a.key} title={a.lastRan ? `דיווח אחרון: ${new Date(a.lastRan).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}${a.summary ? `\n${a.summary}` : ''}` : 'עוד לא רץ (חדש)'} style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12.5px' }}>
                <i style={{ width: 10, height: 10, borderRadius: '50%', background: agentDot[a.state], flexShrink: 0, display: 'inline-block' }} />
                <span style={{ color: a.state === 'ok' ? ceo.textPrimary : ceo.textSecondary }}>{a.name}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '12px', marginTop: '12px', fontSize: '11px', color: ceo.textTertiary }}>
            <span><i style={{ width: 8, height: 8, borderRadius: '50%', background: C.green, display: 'inline-block' }} /> תקין</span>
            <span><i style={{ width: 8, height: 8, borderRadius: '50%', background: '#CA8A04', display: 'inline-block' }} /> יש הערה</span>
            <span><i style={{ width: 8, height: 8, borderRadius: '50%', background: C.orange, display: 'inline-block' }} /> לא רץ בזמן</span>
            <span><i style={{ width: 8, height: 8, borderRadius: '50%', background: C.pink, display: 'inline-block' }} /> נכשל</span>
            <span><i style={{ width: 8, height: 8, borderRadius: '50%', background: C.gray, display: 'inline-block' }} /> עוד לא רץ</span>
          </div>
        </Card>
      </div>
      </details>}
    </div>
  );
}
