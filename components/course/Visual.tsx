'use client';

import { useState } from 'react';
import type { Visual as V, ChartPreset, ChartLine } from '@/lib/course/types';
import { findTerm, GLOSSARY_CATS } from '@/lib/course/glossary';

// הוויזואל של כל סצנה במסלול - אחיד לכל התחנות: גרף נרות מונפש, התראה, טופס פקודה, חישוב,
// השוואה, רשימת צעדים או משפט גדול. בלי תמונות חיצוניות ובלי צילום - הכל נבנה כאן
type Candle = { o: number; c: number; h: number; l: number };

function fromCloses(closes: number[], start: number, overrides: Record<number, Partial<Candle>> = {}): Candle[] {
  const out: Candle[] = [];
  let prev = start;
  closes.forEach((c, i) => {
    const o = overrides[i]?.o ?? prev;
    const w = Math.max(0.6, Math.abs(c - o) * 0.35);
    out.push({ o, c, h: overrides[i]?.h ?? Math.max(o, c) + w, l: overrides[i]?.l ?? Math.min(o, c) - w });
    prev = c;
  });
  return out;
}

const PRESETS: Record<ChartPreset, () => Candle[]> = {
  uptrend: () => fromCloses([92, 94, 93, 96, 99, 97, 100, 103, 102, 106, 109, 107, 111, 114, 113, 117, 120], 91),
  downtrend: () => fromCloses([118, 116, 117, 113, 110, 112, 108, 105, 107, 103, 100, 102, 98, 96, 97, 99, 102], 119, { 13: { l: 94 } }),
  range: () => fromCloses([104, 108, 111, 109, 105, 101, 103, 107, 110.5, 108, 104, 100.8, 102, 106, 109.5, 111, 107], 102),
  energyBall: () => fromCloses([116, 113, 114, 110, 107, 104, 101.2, 100.6, 104.8, 106.5, 108.5], 117, { 7: { l: 97.8, h: 101.6 }, 8: { o: 100.7, l: 100.3 } }),
  failedBreakdown: () => fromCloses([104, 102.5, 103.5, 101.5, 102.5, 101, 101.8, 104, 106, 108], 105, { 6: { o: 101, l: 97.6 } }),
  failedBreakout: () => fromCloses([108, 110, 109, 110.8, 109.5, 111, 110.2, 107.5, 105, 103], 107, { 6: { o: 111, h: 114.4 } }),
  tradePlan: () => fromCloses([93, 95, 94, 96.5, 98, 97, 99, 98.5, 100], 92),
  shortPlan: () => fromCloses([107, 105, 106, 103.5, 102, 103, 101, 101.5, 100], 108),
  gap: () => fromCloses([101, 102.5, 101.5, 103, 102, 93, 94.5, 93.5], 100, { 5: { o: 93.8, h: 94.4 } }),
};

const TONE: Record<ChartLine['tone'], string> = {
  support: 'var(--profit)', resistance: 'var(--loss)', entry: 'var(--sky)', stop: 'var(--loss)', target: 'var(--profit)', neutral: 'var(--text-tertiary)',
};

function Chart({ preset, lines = [], note }: { preset: ChartPreset; lines?: ChartLine[]; note?: string }) {
  const candles = PRESETS[preset]();
  const W = 320, H = 190, padL = 6, padR = lines.length ? 92 : 8, padT = 10, padB = 10;
  const ys = [...candles.flatMap((c) => [c.h, c.l]), ...lines.map((l) => l.y)];
  const lo = Math.min(...ys) - 1, hi = Math.max(...ys) + 1;
  const y = (v: number) => padT + (hi - v) / (hi - lo) * (H - padT - padB);
  const step = (W - padL - padR) / candles.length;
  const bw = Math.max(5, step * 0.56);
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', direction: 'ltr' }} role="img" aria-label="גרף נרות להמחשה">
        {[0.2, 0.4, 0.6, 0.8].map((f) => <line key={f} x1={padL} x2={W - padR + 2} y1={padT + f * (H - padT - padB)} y2={padT + f * (H - padT - padB)} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />)}
        {lines.map((l, i) => (
          <g key={i} className="crs-line" style={{ animationDelay: `${0.5 + i * 0.25}s` }}>
            <line x1={padL} x2={W - padR + 2} y1={y(l.y)} y2={y(l.y)} stroke={TONE[l.tone]} strokeWidth={1.5} strokeDasharray={l.tone === 'support' || l.tone === 'resistance' ? '0' : '5 4'} opacity={0.9} />
            <text x={W - 2} y={y(l.y) + 4} textAnchor="end" fill={TONE[l.tone]} fontSize={10.5} fontFamily="Rubik, sans-serif">{l.label}</text>
          </g>
        ))}
        {candles.map((c, i) => {
          const x = padL + i * step + step / 2;
          const up = c.c >= c.o;
          const col = up ? 'var(--profit)' : 'var(--loss)';
          return (
            <g key={i} className="crs-candle" style={{ animationDelay: `${i * 0.045}s` }}>
              <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={1.2} />
              <rect x={x - bw / 2} y={y(Math.max(c.o, c.c))} width={bw} height={Math.max(1.5, Math.abs(y(c.o) - y(c.c)))} rx={1.2} fill={col} />
            </g>
          );
        })}
      </svg>
      {note && <figcaption style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', textAlign: 'center', marginTop: 6 }}>{note}</figcaption>}
    </figure>
  );
}

const card: React.CSSProperties = { background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, padding: 14, boxShadow: '0 10px 30px rgba(0,0,0,0.25)' };
const num = (n: number) => `$${n.toLocaleString('en-US')}`;

export default function Visual({ v }: { v: V }) {
  switch (v.type) {
    case 'chart':
      return <Chart preset={v.preset} lines={v.lines} note={v.note} />;
    case 'alert':
      return (
        <div style={{ ...card, borderRight: `3px solid ${v.direction === 'long' ? 'var(--profit)' : 'var(--loss)'}` }}>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 6 }}>התראה חדשה · עסקה נפתחה</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <b style={{ fontSize: 20, fontFamily: 'var(--font-mono)' }}>{v.symbol}</b>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 5, border: `1px solid ${v.direction === 'long' ? 'var(--profit)' : 'var(--loss)'}`, color: v.direction === 'long' ? 'var(--profit)' : 'var(--loss)' }}>{v.direction === 'long' ? 'LONG' : 'SHORT'}</span>
            {v.half && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 5, color: 'var(--lavender)', border: '1px solid var(--lavender)' }}>½ חצי כמות</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${v.maxEntry ? 4 : 3}, 1fr)`, gap: 6, textAlign: 'center' }}>
            {[['סטופ', v.stop, 'var(--loss)'], ['כניסה', v.entry, 'var(--text-primary)'], ...(v.maxEntry ? [['כניסה מקסימלית', v.maxEntry, 'var(--text-secondary)']] : []), ['יעד', v.target, 'var(--profit)']].map(([l, n, col]) => (
              <div key={String(l)} style={{ background: 'var(--bg-void)', borderRadius: 8, padding: '6px 2px' }}>
                <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>{l}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: String(col) }}>{num(Number(n))}</div>
              </div>
            ))}
          </div>
        </div>
      );
    case 'ticket':
      return (
        <div style={{ ...card, fontSize: 13 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            {(['קנייה', 'מכירה'] as const).map((s) => (
              <span key={s} style={{ flex: 1, textAlign: 'center', padding: '6px', borderRadius: 8, fontWeight: 700, background: v.side === s ? (s === 'קנייה' ? 'var(--profit-bg)' : 'var(--loss-bg)') : 'transparent', color: v.side === s ? (s === 'קנייה' ? 'var(--profit)' : 'var(--loss)') : 'var(--text-tertiary)', border: '1px solid var(--border-hairline-strong)' }}>{s}</span>
            ))}
          </div>
          {[['סימבול', v.symbol], ['כמות', String(v.qty)], ['סוג פקודה', v.order], ...(v.price !== undefined ? [['מחיר', num(v.price)]] : [])].map(([l, val]) => (
            <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 2px', borderBottom: '1px solid var(--border-hairline)' }}>
              <span style={{ color: 'var(--text-tertiary)' }}>{l}</span>
              <b style={{ fontFamily: l === 'סוג פקודה' ? 'inherit' : 'var(--font-mono)', color: l === 'סוג פקודה' ? 'var(--lavender)' : 'var(--text-primary)' }}>{val}</b>
            </div>
          ))}
          {v.note && <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-secondary)' }}>{v.note}</div>}
        </div>
      );
    case 'calc':
      return (
        <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
          {v.rows.map(([a, b], i) => (
            <div key={i} className="crs-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--border-hairline)', fontSize: 13.5, animationDelay: `${0.15 + i * 0.35}s` }}>
              <span style={{ color: 'var(--text-secondary)', unicodeBidi: 'plaintext' }}>{a}</span><b style={{ textAlign: 'left', unicodeBidi: 'plaintext' }}>{b}</b>
            </div>
          ))}
          <div className="crs-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '12px 14px', background: 'color-mix(in srgb, var(--st, #FFB648) 16%, transparent)', animationDelay: `${0.15 + v.rows.length * 0.35}s` }}>
            <span style={{ color: 'var(--st, var(--lavender))', fontWeight: 600, unicodeBidi: 'plaintext' }}>{v.result[0]}</span><b style={{ color: 'var(--st, var(--lavender))', fontSize: 17, unicodeBidi: 'plaintext' }}>{v.result[1]}</b>
          </div>
        </div>
      );
    case 'versus':
      return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[v.left, v.right].map((side, i) => (
            <div key={i} style={{ ...card, borderTop: `3px solid ${i === 0 ? 'var(--profit)' : 'var(--loss)'}` }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>{side.title}</div>
              {side.points.map((p) => <div key={p} style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: '4px 0', lineHeight: 1.4, unicodeBidi: 'plaintext', textAlign: 'right' }}>{p}</div>)}
            </div>
          ))}
        </div>
      );
    case 'terms':
      return <Terms items={v.items} />;
    case 'big':
      return (
        <div style={{ textAlign: 'center', padding: '26px 6px', position: 'relative' }}>
          <div aria-hidden style={{ position: 'absolute', inset: '10% 20%', background: 'radial-gradient(closest-side, var(--st, #FF2D78), transparent)', opacity: 0.28, filter: 'blur(28px)' }} />
          <div className="crs-pop" style={{ position: 'relative', fontSize: 'clamp(34px, 10vw, 52px)', fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.5px', color: 'var(--text-primary)' }}>{v.text}</div>
          {v.sub && <div className="crs-row" style={{ position: 'relative', fontSize: 15, color: 'var(--st, var(--lavender))', marginTop: 12, fontWeight: 500, animationDelay: '.35s' }}>{v.sub}</div>}
        </div>
      );
    case 'steps':
      return (
        <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {v.items.map((t, i) => (
            <li key={t} className="crs-row" style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14.5, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', animationDelay: `${0.1 + i * 0.28}s` }}>
              <span style={{ width: 28, height: 28, flex: 'none', borderRadius: 9, background: 'var(--st, var(--lavender))', color: '#1A181C', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800 }}>{i + 1}</span>
              <span style={{ lineHeight: 1.45 }}>{t}</span>
            </li>
          ))}
        </ol>
      );
  }
}

// צ'יפים של מונחים - לחיצה פותחת את ההסבר מהמילון, בצבע של הנושא שלו
function Terms({ items }: { items: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const def = open ? findTerm(open) : undefined;
  const colorOf = (t: string) => GLOSSARY_CATS.find((c) => c.terms.includes(findTerm(t)?.term || t))?.color || 'var(--lavender)';
  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {items.map((t, i) => (
          <button key={t} type="button" className="crs-row" onClick={() => setOpen(open === t ? null : t)}
            style={{ padding: '9px 15px', borderRadius: 999, border: `1px solid ${colorOf(t)}66`, background: open === t ? `${colorOf(t)}26` : 'rgba(255,255,255,0.04)', color: colorOf(t), fontSize: 14.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', animationDelay: `${i * 0.1}s` }}>{t}</button>
        ))}
      </div>
      {def && <div style={{ marginTop: 12, fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-secondary)', textAlign: 'center' }}><b style={{ color: colorOf(def.term) }}>{def.term}:</b> {def.def}</div>}
    </div>
  );
}
