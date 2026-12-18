'use client';

// חדר הבקרה (שירן 17.12: "אני נכנסת לבורד ורואה נתונים, וכל ריבוע - לוחצת ומגיעה ללשונית הרלוונטית... מבט מלמעלה,
// כל מחלקה עם המספרים שלה, בלי מלל"). ריבוע לכל מחלקה: מספר גדול, מגמה, נקודת מצב, ולחיצה = העמוד של המחלקה.
// כל הנתונים אמיתיים (ceo-metrics, trial-stats, retention-stats, cancellations); אין נתון - "—".
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Metrics = {
  kpi: { mrr: number | null; mrrPrev: number | null; active: number; leads7: number; leadsPrev7: number; churnPct: number | null; left30: number; reachPct: number | null };
  mrrSeries: { label: string; value: number }[];
  subsDaily: { label: string; value: number }[];
  weekly: { label: string; joins: number; leaves: number }[];
  leadsDaily: { label: string; plan: number; live: number; pay: number; mentoring: number; alerts: number }[];
  goals: { key: string; current: number | null; target: number }[];
  agents: { state: string }[];
};
type TrialT = { signups: number; stay: number; trial: number; pending: number; paidLeaving: number; paidLeft: number; leftBefore: number };
type Life = { lifeMonths: number; ltv: number; costPerLead: number | null; maxCostPerMember: number; costPerLeadAt?: string | null; costPerLeadTarget?: number };
type Dot = 'ok' | 'watch' | 'stuck' | null;
const DOT: Record<string, string> = { ok: '#16A34A', watch: '#D97706', stuck: '#DC2626' };

const W = 160, H = 40;
function spark(vals: number[]) {
  if (vals.length < 2) return { line: '', area: '' };
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 8)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return { line: d, area: `${d} L${W},${H} L0,${H} Z` };
}

function Delta({ now, prev, invert }: { now: number | null | undefined; prev: number | null | undefined; invert?: boolean }) {
  if (now == null || prev == null || prev === 0) return null;
  const p = Math.round(((now - prev) / prev) * 100);
  if (p === 0) return null;
  const good = invert ? p < 0 : p > 0;
  return <span style={{ fontSize: 12, fontWeight: 800, color: good ? '#0F9D58' : '#E0186A', background: good ? 'rgba(15,157,88,0.10)' : 'rgba(224,24,106,0.10)', borderRadius: 999, padding: '2px 8px' }}>{p > 0 ? '▲' : '▼'} {Math.abs(p)}%</span>;
}

function Tile({ label, value, sub, series, color = '#7B2FF7', delta, href, dot, hero }: { label: string; value: string; sub?: string; series?: number[]; color?: string; delta?: React.ReactNode; href: string; dot?: Dot; hero?: boolean }) {
  const s = useMemo(() => spark(series || []), [series]);
  const id = `g${label.length}${color.replace('#', '')}`;
  return (
    <Link href={href} style={{ textDecoration: 'none', color: 'inherit', gridColumn: undefined }} className="pulse-tile">
      <div style={{ background: hero ? 'linear-gradient(135deg,#FF3E8C 0%,#7B2FF7 100%)' : ceo.surface, color: hero ? '#fff' : 'inherit', borderRadius: 26, padding: '16px 18px 12px', border: hero ? 'none' : `1px solid ${ceo.border}`, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', minHeight: 150, transition: 'transform .15s ease, box-shadow .15s ease' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: hero ? 'rgba(255,255,255,0.9)' : ceo.textSecondary, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {dot && <i style={{ width: 9, height: 9, borderRadius: 99, background: DOT[dot], flexShrink: 0 }} />}{label}
          </span>
          {delta}
        </div>
        <div style={{ fontSize: 'clamp(30px, 3.6vw, 40px)', fontWeight: 800, letterSpacing: '-0.02em', marginTop: 8, lineHeight: 1 }}>{value}</div>
        {sub && <div style={{ fontSize: 12.5, color: hero ? 'rgba(255,255,255,0.85)' : ceo.textTertiary, marginTop: 6 }}>{sub}</div>}
        {s.line && (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: 40, marginTop: 'auto', paddingTop: 8, transform: 'scaleX(-1)' }} aria-hidden>
            <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
            <path d={s.area} fill={`url(#${id})`} />
            <path d={s.line} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
    </Link>
  );
}

// מצטרפים מול עוזבים - שני קווים
function JoinsLeaves({ weekly }: { weekly: Metrics['weekly'] }) {
  const w = 900, h = 150, pad = 18;
  const max = Math.max(1, ...weekly.flatMap((x) => [x.joins, x.leaves]));
  const xy = (i: number, v: number) => [pad + (i / Math.max(1, weekly.length - 1)) * (w - pad * 2), h - pad - (v / max) * (h - pad * 2)];
  const path = (k: 'joins' | 'leaves') => weekly.map((x, i) => { const [a, b] = xy(i, x[k]); return `${i ? 'L' : 'M'}${a},${b}`; }).join(' ');
  const tot = (k: 'joins' | 'leaves') => weekly.slice(-4).reduce((s, x) => s + x[k], 0);
  return (
    <Link href="/admin/member-lifetime" style={{ textDecoration: 'none', color: 'inherit' }}>
      <div style={{ background: ceo.surface, borderRadius: 26, padding: 18, border: `1px solid ${ceo.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 13.5, color: ceo.textSecondary, fontWeight: 700 }}>מצטרפים מול עוזבים · 8 שבועות</span>
          <span style={{ fontSize: 13, fontWeight: 700 }}>
            <span style={{ color: '#0F9D58' }}>● {tot('joins')} הצטרפו</span>
            <span style={{ color: '#E0186A', marginInlineStart: 12 }}>● {tot('leaves')} עזבו</span>
            <span style={{ color: ceo.textTertiary, fontWeight: 500 }}> · 4 שבועות</span>
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', marginTop: 8, transform: 'scaleX(-1)' }} aria-hidden>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={pad} x2={w - pad} y1={pad + f * (h - pad * 2)} y2={pad + f * (h - pad * 2)} stroke="rgba(17,24,39,0.06)" />)}
          {(['joins', 'leaves'] as const).map((k) => (
            <g key={k}>
              <path d={path(k)} fill="none" stroke={k === 'joins' ? '#0F9D58' : '#E0186A'} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {weekly.map((x, i) => { const [a, b] = xy(i, x[k]); return <circle key={i} cx={a} cy={b} r="4" fill="#fff" stroke={k === 'joins' ? '#0F9D58' : '#E0186A'} strokeWidth="2.5" />; })}
            </g>
          ))}
        </svg>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: ceo.textTertiary, padding: '0 4px' }}>
          {weekly.map((x, i) => <span key={i}>{i % 2 === 1 || i === weekly.length - 1 ? x.label : ''}</span>)}
        </div>
      </div>
    </Link>
  );
}

export default function BusinessPulse({ tasksCount }: { tasksCount?: number | null }) {
  const [m, setM] = useState<Metrics | null>(null);
  const [tr, setTr] = useState<TrialT | null>(null);
  const [life, setLife] = useState<Life | null>(null);
  const [canc, setCanc] = useState<{ pending: number; atRisk: number } | null>(null);
  const [trades, setTrades] = useState<number | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const h = { Authorization: `Bearer ${session?.access_token || ''}` };
      const j = (u: string) => fetch(u, { headers: h }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      j('/api/admin/ceo-metrics').then(setM);
      j('/api/admin/trial-stats').then((x) => x?.totals && setTr(x.totals));
      j('/api/admin/retention-stats').then((x) => x?.lifeMonths && setLife(x));
      j('/api/admin/cancellations').then((x) => {
        if (!x?.items) return;
        const pend = x.items.filter((c: { status: string }) => c.status === 'pending');
        const price = (id: string | null) => x.members.find((mm: { id: string }) => mm.id === id)?.price ?? 400;
        setCanc({ pending: pend.length, atRisk: pend.reduce((s: number, c: { userId: string | null }) => s + price(c.userId), 0) });
      });
      supabase.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'open').then(({ count }) => setTrades(count ?? null));
    })();
  }, []);

  const k = m?.kpi;
  const subs = m?.subsDaily.map((x) => x.value) || [];
  const leads = m?.leadsDaily.map((x) => x.plan + x.live + x.pay + x.mentoring + (x.alerts || 0)) || [];
  const goal = (key: string) => m?.goals.find((g) => g.key === key);
  const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('he-IL'));
  const left = tr ? tr.paidLeaving + tr.paidLeft + tr.leftBefore : 0;
  const agentsBad = m ? m.agents.filter((a) => a.state === 'error' || a.state === 'late').length : null;
  const followers = goal('channel_followers');
  const freeSubs = goal('lead_push');

  return (
    <div style={{ marginBottom: 16 }}>
      <style>{`.pulse-tile:hover > div { transform: translateY(-2px); box-shadow: 0 12px 28px -16px rgba(20,19,28,0.35); } @media (max-width: 560px) { .pulse-tile { grid-column: auto !important; } } .pulse-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); } @media (min-width: 1000px) { .pulse-grid { grid-template-columns: repeat(6, 1fr); } }`}</style>
      <div className="pulse-grid">
        <Tile hero label="משימות היום" value={tasksCount == null ? '…' : String(tasksCount)} sub={tasksCount === 0 ? 'הכול בוצע' : 'לחיצה - הרשימה המלאה עם ווטסאפ מוכן'} href="/admin/today" />
        <Tile label="מנויים פעילים" value={fmt(k?.active)} series={subs} delta={<Delta now={subs[subs.length - 1]} prev={subs[0]} />} sub="45 ימים" href="/admin/subscribers" dot={k ? 'ok' : null} />
        <Tile label="הכנסה חודשית" value={k?.mrr != null ? `₪${fmt(k.mrr)}` : '—'} series={m?.mrrSeries.map((x) => x.value)} color="#E0186A" delta={<Delta now={k?.mrr} prev={k?.mrrPrev} />} sub="מול החודש הקודם" href="/admin/member-lifetime" />
        <Tile label="מבצע ₪1" value={tr ? `${tr.stay}` : '—'} sub={tr ? `נשארו · ${tr.trial + tr.pending} בחודש ה-₪1 · ${left} עזבו` : undefined} color="#0F9D58" href="/admin/trial-stats" dot={tr ? (tr.stay >= left ? 'ok' : 'watch') : null} />
        <Tile label="ביטולים" value={canc ? String(canc.pending) : '—'} sub={canc ? `ביקשו לבטל · ₪${fmt(canc.atRisk)} בסיכון בחודש` : undefined} href="/admin/cancellations" dot={canc ? (canc.pending ? 'watch' : 'ok') : null} />
        <Tile label="עזיבה ב-30 יום" value={k?.churnPct != null ? `${k.churnPct}%` : '—'} sub={k ? `${k.left30} עזבו · מנוי נשאר ${life ? `${life.lifeMonths} חודשים` : '…'}` : undefined} href="/admin/member-lifetime" dot={k?.churnPct != null ? (k.churnPct <= 6 ? 'ok' : k.churnPct <= 12 ? 'watch' : 'stuck') : null} />
        <Tile label="לידים השבוע" value={fmt(k?.leads7)} series={leads} color="#F59E0B" delta={<Delta now={k?.leads7} prev={k?.leadsPrev7} />} sub={life?.costPerLead ? `₪${life.costPerLead} לליד בקמפיין` : 'מול השבוע הקודם'} href="/admin/new-leads" dot={k ? (k.leads7 >= 25 ? 'ok' : k.leads7 >= 12 ? 'watch' : 'stuck') : null} />
        <Tile label="התראות - לא מנויים" value={fmt(freeSubs?.current)} sub={freeSubs ? `מנויים עם התראות: ${fmt((k as any)?.pushSubscribers)}` : undefined} color="#2563EB" href="/admin/push-subscriptions" dot={freeSubs?.current != null ? (freeSubs.current >= freeSubs.target ? 'ok' : 'watch') : null} />
        <Tile label="הערוץ" value={fmt(followers?.current)} sub={followers ? `עוקבים · יעד ${followers.target}` : undefined} color="#25D366" href="/admin/channel" dot={followers?.current != null ? (followers.current >= followers.target ? 'ok' : 'watch') : null} />
        <Tile label="סושיאל וקמפיין" value={life?.costPerLead ? `₪${life.costPerLead}` : '—'} dot={life?.costPerLead ? (life.costPerLead <= (life.costPerLeadTarget ?? 15) ? 'ok' : life.costPerLead <= 25 ? 'watch' : 'stuck') : null} sub={life?.costPerLead ? `לליד · יעד עד ₪${life.costPerLeadTarget ?? 15}${life.costPerLeadAt ? ` · נכון ל-${new Date(life.costPerLeadAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })}` : ''}` : undefined} color="#C13584" href="/admin/marketing" />
        <Tile label="תיק המסחר" value={trades == null ? '—' : String(trades)} sub="עסקאות פתוחות" href="/admin/trades" dot={trades == null ? null : 'ok'} />
        <Tile label="הצוות (הסוכנים)" value={agentsBad == null ? '—' : agentsBad === 0 ? '✓' : String(agentsBad)} sub={agentsBad ? 'לא רצו בזמן' : 'כולם רצים'} href="/admin/agents" dot={agentsBad == null ? null : agentsBad ? 'stuck' : 'ok'} />
      </div>
      {m && <div style={{ marginTop: 12 }}><JoinsLeaves weekly={m.weekly} /></div>}
    </div>
  );
}
