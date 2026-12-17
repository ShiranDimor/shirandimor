'use client';

// "הדופק של העסק" (שירן 17.12: "אני תמיד אעדיף פחות מילים ויותר סטטיסטיקות... אף מנכ"ל לא היה מבין את העסק שלו ככה").
// ראש הלוח: מספרים גדולים + מגמה בגרף, בלי משפטים. כל הנתונים אמיתיים מ-ceo-metrics ו-trial-stats; אין נתון - מוצג "—".
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Metrics = {
  kpi: { mrr: number | null; mrrPrev: number | null; active: number; leads7: number; leadsPrev7: number; churnPct: number | null; left30: number; reachPct: number | null };
  mrrSeries: { label: string; value: number }[];
  subsDaily: { label: string; value: number }[];
  weekly: { label: string; joins: number; leaves: number }[];
  leadsDaily: { label: string; plan: number; live: number; pay: number; mentoring: number }[];
  goals: { key: string; current: number | null; target: number }[];
};
type Trial = { totals: { signups: number; decided: number; paid: number; stay: number; trial: number; pending: number; paidLeaving: number; paidLeft: number; leftBefore: number } };

const W = 160, H = 46;
function spark(vals: number[]) {
  if (vals.length < 2) return { line: '', area: '' };
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 8)]);
  // קו חלק (קטמול-רום ← בזייה)
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return { line: d, area: `${d} L${W},${H} L0,${H} Z` };
}

function Delta({ now, prev, invert }: { now: number | null; prev: number | null; invert?: boolean }) {
  if (now === null || prev === null || prev === 0) return null;
  const p = Math.round(((now - prev) / prev) * 100);
  if (p === 0) return <span style={{ fontSize: 12.5, color: ceo.textTertiary, fontWeight: 700 }}>ללא שינוי</span>;
  const good = invert ? p < 0 : p > 0;
  return (
    <span style={{ fontSize: 12.5, fontWeight: 800, color: good ? '#0F9D58' : '#E0186A', background: good ? 'rgba(15,157,88,0.10)' : 'rgba(224,24,106,0.10)', borderRadius: 999, padding: '3px 9px' }}>
      {p > 0 ? '▲' : '▼'} {Math.abs(p)}%
    </span>
  );
}

function Tile({ label, value, sub, series, color, delta, href }: { label: string; value: string; sub?: string; series?: number[]; color: string; delta?: React.ReactNode; href?: string }) {
  const s = useMemo(() => spark(series || []), [series]);
  const id = `g${label.length}${color.replace('#', '')}`;
  const body = (
    <div style={{ background: ceo.surface, borderRadius: 26, padding: '18px 18px 12px', border: `1px solid ${ceo.border}`, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 13, color: ceo.textTertiary, fontWeight: 600 }}>{label}</span>
        {delta}
      </div>
      <div style={{ fontSize: 'clamp(28px, 3.4vw, 38px)', fontWeight: 800, letterSpacing: '-0.02em', marginTop: 6, lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginTop: 6 }}>{sub}</div>}
      {s.line && (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: 46, marginTop: 'auto', paddingTop: 10, transform: 'scaleX(-1)' }} aria-hidden>
          <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          <path d={s.area} fill={`url(#${id})`} />
          <path d={s.line} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  );
  return href ? <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>{body}</Link> : body;
}

// מצטרפים מול עוזבים - שני קווים חלקים, בלי עמודות
function JoinsLeaves({ weekly }: { weekly: Metrics['weekly'] }) {
  const w = 520, h = 150, pad = 18;
  const max = Math.max(1, ...weekly.flatMap((x) => [x.joins, x.leaves]));
  const xy = (i: number, v: number) => [pad + (i / Math.max(1, weekly.length - 1)) * (w - pad * 2), h - pad - (v / max) * (h - pad * 2)];
  const path = (k: 'joins' | 'leaves') => weekly.map((x, i) => { const [a, b] = xy(i, x[k]); return `${i ? 'L' : 'M'}${a},${b}`; }).join(' ');
  const tot = (k: 'joins' | 'leaves') => weekly.slice(-4).reduce((s, x) => s + x[k], 0);
  return (
    <div style={{ background: ceo.surface, borderRadius: 26, padding: 18, border: `1px solid ${ceo.border}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 13, color: ceo.textTertiary, fontWeight: 600 }}>מצטרפים מול עוזבים · 8 שבועות</span>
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
  );
}

// מבצע ה-₪1 (שירן 17.12: "כמה נרשמו, כמה נשארו, כמה עזבו") - שלושה מספרים ופס אחד
function TrialFlow({ t }: { t: Trial['totals'] | null }) {
  const left = t ? t.paidLeaving + t.paidLeft + t.leftBefore : 0;
  const parts = t ? [
    { n: t.stay, l: 'נשארו ומשלמים', c: '#0F9D58' },
    { n: t.trial + t.pending, l: 'עדיין בחודש ה-₪1', c: '#7B2FF7' },
    { n: left, l: 'עזבו או מבטלים', c: '#E0186A' },
  ] : [];
  return (
    <Link href="/admin/trial-stats" style={{ textDecoration: 'none', color: 'inherit' }}>
      <div style={{ background: ceo.surface, borderRadius: 26, padding: 18, border: `1px solid ${ceo.border}`, height: '100%', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 13, color: ceo.textTertiary, fontWeight: 600 }}>מבצע ₪1</span>
          {t && <span style={{ fontSize: 13, fontWeight: 700 }}>{t.signups} נרשמו</span>}
        </div>
        {!t && <div style={{ fontSize: 13, color: ceo.textTertiary, marginTop: 30 }}>—</div>}
        {t && (
          <>
            <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', marginTop: 16, gap: 3 }}>
              {parts.filter((p) => p.n > 0).map((p) => <div key={p.l} style={{ flex: p.n, background: p.c }} />)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 14 }}>
              {parts.map((p) => (
                <div key={p.l}>
                  <div style={{ fontSize: 34, fontWeight: 800, color: p.c, lineHeight: 1 }}>{p.n}</div>
                  <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginTop: 6 }}>{p.l}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Link>
  );
}

export default function BusinessPulse() {
  const [m, setM] = useState<Metrics | null>(null);
  const [tr, setTr] = useState<Trial['totals'] | null>(null);
  const [life, setLife] = useState<{ lifeMonths: number; ltv: number } | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const h = { Authorization: `Bearer ${session?.access_token || ''}` };
      fetch('/api/admin/ceo-metrics', { headers: h }).then((r) => (r.ok ? r.json() : null)).then(setM).catch(() => {});
      fetch('/api/admin/retention-stats', { headers: h }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.lifeMonths && setLife(j)).catch(() => {});
      fetch('/api/admin/trial-stats', { headers: h }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.totals && setTr(j.totals)).catch(() => {});
    })();
  }, []);

  const k = m?.kpi;
  const subs = m?.subsDaily.map((x) => x.value) || [];
  const leads = m?.leadsDaily.map((x) => x.plan + x.live + x.pay + x.mentoring) || [];
  const leadPush = m?.goals.find((g) => g.key === 'lead_push')?.current ?? null;
  const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('he-IL'));

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <Tile label="מנויים פעילים" value={fmt(k?.active)} series={subs} color="#7B2FF7" delta={<Delta now={subs[subs.length - 1] ?? null} prev={subs[0] ?? null} />} sub="45 ימים" href="/admin/trials" />
        <Tile label="הכנסה חודשית" value={k?.mrr != null ? `₪${fmt(k.mrr)}` : '—'} series={m?.mrrSeries.map((x) => x.value)} color="#E0186A" delta={<Delta now={k?.mrr ?? null} prev={k?.mrrPrev ?? null} />} sub="מול החודש הקודם" />
        <Tile label="לידים השבוע" value={fmt(k?.leads7)} series={leads} color="#F59E0B" delta={<Delta now={k?.leads7 ?? null} prev={k?.leadsPrev7 ?? null} />} sub="מול השבוע הקודם" href="/admin/new-leads" />
        <Tile label="עזיבה ב-30 יום" value={k?.churnPct != null ? `${k.churnPct}%` : '—'} color="#0F9D58" sub={k ? `${k.left30} עזבו` : undefined} />
        <Tile label="מנוי נשאר בממוצע" value={life ? `${life.lifeMonths} חודשים` : '—'} color="#7B2FF7" sub={life ? `מכניס ₪${life.ltv.toLocaleString('he-IL')}` : undefined} href="/admin/member-lifetime" />
        <Tile label="מקבלים עדכונים בחינם" value={fmt(leadPush)} color="#2563EB" sub="התראות + מייל, לא מנויים" />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12, marginTop: 12 }}>
        {m && <JoinsLeaves weekly={m.weekly} />}
        <TrialFlow t={tr} />
      </div>
    </div>
  );
}
