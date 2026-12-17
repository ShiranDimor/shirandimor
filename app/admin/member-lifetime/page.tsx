'use client';

// כמה זמן מנוי נשאר ומה הוא שווה (שירן 17.12) - מספרים וגרפים, מינימום מילים.
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type R = {
  total: number; active: number; left: number; lifeMonths: number; medianLeftMonths: number | null; avgLeftMonths: number | null;
  avgPrice: number; ltv: number; maxCostPerMember: number; costPerLead: number | null;
  curve: { month: number; pct: number }[]; buckets: { label: string; n: number }[];
  offers: { offer: string; n: number; active: number; after3: number; avgLeft: number | null; young: boolean }[];
};
const money = (n: number) => `₪${n.toLocaleString('he-IL')}`;

function Curve({ pts }: { pts: R['curve'] }) {
  const w = 560, h = 200, px = 30, py = 18;
  const xy = (i: number, p: number) => [px + (i / (pts.length - 1)) * (w - px * 2), py + (1 - p / 100) * (h - py * 2)];
  const d = pts.map((p, i) => { const [x, y] = xy(i, p.pct); return `${i ? 'L' : 'M'}${x},${y}`; }).join(' ');
  const area = `${d} L${xy(pts.length - 1, 0)[0]},${h - py} L${px},${h - py} Z`;
  const marks = [1, 3, 6, 12].filter((m) => m < pts.length);
  return (
    <svg viewBox={`0 0 ${w} ${h + 22}`} style={{ width: '100%', height: 'auto', transform: 'scaleX(-1)' }} aria-hidden>
      <defs><linearGradient id="cv" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7B2FF7" stopOpacity="0.3" /><stop offset="1" stopColor="#7B2FF7" stopOpacity="0" /></linearGradient></defs>
      {[25, 50, 75].map((g) => <line key={g} x1={px} x2={w - px} y1={xy(0, g)[1]} y2={xy(0, g)[1]} stroke="rgba(17,24,39,0.06)" />)}
      <path d={area} fill="url(#cv)" />
      <path d={d} fill="none" stroke="#7B2FF7" strokeWidth="3.5" strokeLinejoin="round" />
      {marks.map((m) => { const [x, y] = xy(m, pts[m].pct); return (
        <g key={m}>
          <circle cx={x} cy={y} r="6" fill="#fff" stroke="#7B2FF7" strokeWidth="3" />
          <text x={x} y={y - 14} textAnchor="middle" fontSize="16" fontWeight="800" fill="#151821" transform={`scale(-1,1) translate(${-2 * x},0)`}>{pts[m].pct}%</text>
          <text x={x} y={h + 14} textAnchor="middle" fontSize="13" fill="#7A8091" transform={`scale(-1,1) translate(${-2 * x},0)`}>{m === 12 ? 'שנה' : m === 1 ? 'חודש' : `${m} חודשים`}</text>
        </g>
      ); })}
    </svg>
  );
}

export default function RetentionPage() {
  const [r, setR] = useState<R | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/retention-stats', { headers: { Authorization: `Bearer ${session?.access_token || ''}` }, cache: 'no-store' }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) { setErr(j?.error || 'לא הצלחנו לטעון'); return; }
      setR(j);
    })();
  }, []);

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 28, padding: 22, marginBottom: 14 };
  const maxB = r ? Math.max(1, ...r.buckets.map((b) => b.n)) : 1;

  return (
    <CeoShell title="כמה זמן מנוי נשאר">
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        {err && <div style={{ ...card, color: ceo.danger }}>{err}</div>}
        {!r && !err && <div style={{ ...card, color: ceo.textTertiary }}>מחשבת…</div>}
        {r && (
          <>
            {/* שלושת המספרים */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 14 }}>
              {[
                { n: `${r.lifeMonths}`, u: 'חודשים', l: 'מנוי נשאר בממוצע', bg: 'linear-gradient(135deg,#7B2FF7,#A23BEA)' },
                { n: money(r.ltv), u: '', l: `מנוי מכניס בממוצע (${r.lifeMonths} × ₪${r.avgPrice})`, bg: 'linear-gradient(135deg,#FF3E8C,#FF7A45)' },
                { n: money(r.maxCostPerMember), u: '', l: 'מקסימום לשלם על מנוי חדש (שליש)', bg: 'linear-gradient(135deg,#0F9D58,#34C38F)' },
              ].map((x) => (
                <div key={x.l} style={{ borderRadius: 28, padding: '22px 22px', color: '#fff', background: x.bg }}>
                  <div style={{ fontSize: 'clamp(38px, 6vw, 52px)', fontWeight: 800, lineHeight: 1 }}>{x.n}<span style={{ fontSize: 20, marginInlineStart: 6 }}>{x.u}</span></div>
                  <div style={{ fontSize: 14, opacity: 0.92, marginTop: 10 }}>{x.l}</div>
                </div>
              ))}
            </div>

            {/* עלות ליד */}
            {r.costPerLead && (
              <div style={{ ...card, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                <div><div style={{ fontSize: 30, fontWeight: 800 }}>{money(r.costPerLead)}</div><div style={{ fontSize: 13, color: ceo.textSecondary }}>עלות ליד בקמפיין</div></div>
                <div><div style={{ fontSize: 30, fontWeight: 800 }}>{Math.floor(r.maxCostPerMember / r.costPerLead)}</div><div style={{ fontSize: 13, color: ceo.textSecondary }}>לידים שמותר לשלם על כל מנוי</div></div>
                <div><div style={{ fontSize: 30, fontWeight: 800, color: '#0F9D58' }}>1 מ-{Math.floor(r.maxCostPerMember / r.costPerLead)}</div><div style={{ fontSize: 13, color: ceo.textSecondary }}>מספיק שליד אחד יהפוך למנוי</div></div>
              </div>
            )}

            {/* עקומת השרידות */}
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 16, fontWeight: 800 }}>כמה עדיין מנויים אחרי…</span>
                <span style={{ fontSize: 13, color: ceo.textTertiary }}>{r.total} מנויים מאז 2.2025 · {r.active} פעילים · {r.left} עזבו</span>
              </div>
              <Curve pts={r.curve} />
            </div>

            {/* מתי עוזבים */}
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 16, fontWeight: 800 }}>מתי עוזבים</span>
                {r.medianLeftMonths !== null && <span style={{ fontSize: 13, color: ceo.textTertiary }}>חצי ממי שעזב - עזב תוך {r.medianLeftMonths} חודשים</span>}
              </div>
              {r.buckets.map((b) => (
                <div key={b.label} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <span style={{ width: 96, fontSize: 13.5, color: ceo.textSecondary, flexShrink: 0 }}>{b.label}</span>
                  <div style={{ flex: 1, height: 22, background: ceo.neutralBg, borderRadius: 11, overflow: 'hidden' }}>
                    <div style={{ width: `${(b.n / maxB) * 100}%`, height: '100%', borderRadius: 11, background: 'linear-gradient(to left, #FF3E8C, #7B2FF7)' }} />
                  </div>
                  <span style={{ width: 30, fontSize: 15, fontWeight: 800 }}>{b.n}</span>
                </div>
              ))}
            </div>

            {/* לפי ההטבה שבה נכנסו */}
            <div style={card}>
              <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 14 }}>לפי ההטבה שבה נכנסו · נשארו אחרי 3 חודשים</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                {r.offers.map((o) => (
                  <div key={o.offer} style={{ background: ceo.surfaceRaised, borderRadius: 20, padding: '14px 16px' }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>{o.offer}</div>
                    <div style={{ fontSize: 32, fontWeight: 800, marginTop: 6, color: o.after3 >= 50 ? '#0F9D58' : o.after3 >= 35 ? '#D97706' : '#E0186A' }}>{o.young ? '—' : `${o.after3}%`}</div>
                    <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginTop: 4 }}>{o.n} נכנסו · {o.active} פעילים{o.young ? ' · מוקדם למדוד' : ''}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </CeoShell>
  );
}
