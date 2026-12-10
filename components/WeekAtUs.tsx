'use client';

// "השבוע אצלנו" - בדף הבית למבקרים, במקום בועות התשואה החודשית (שירן 10.12: "לידים חדשים נכנסים ורואים
// את החודשים של התיק שלי ולצערי הוא לא מזהיר... תשנה איך שאתה חושב שהכי ימיר ומושך את העין").
// שלושה כרטיסים שמתחלפים לבד ולא תלויים בחודש טוב או רע: הלייב הפתוח הבא (הרשמה), מניות על הכוונת
// מסוכן הסווינג (בלי סימבולים ובלי מחירים - טבלה ציבורית swing_teaser), והעסקה האחרונה שנפתחה עם
// כניסה/סטופ/יעד שנקבעו מראש. התיק המלא - כולל ההפסדים - נשאר בלחיצה אחת.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import TradeDisclaimer from '@/components/TradeDisclaimer';

type Live = { id: string; title: string; scheduled_at: string };
type Teaser = { sector: string; zb: number; zt: number; bars: number[][] };
export type OpenTrade = { symbol: string; entry_price: number | string; stop_loss: number | string; target_price: number | string | null; opened_at: string };

const he = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' });
  const dm = d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
  const hm = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const key = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return `${key === today ? 'היום · ' : key === tomorrow ? 'מחר · ' : ''}${day} ${dm} · ${hm}`;
};
const cleanTitle = (t: string) => t.replace(/^מפגש פתוח לכולם\s*-\s*/, '').replace(/\s*-?\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '').trim();

function Mini({ t }: { t: Teaser }) {
  const w = 160, h = 64, n = t.bars.length, st = w / n, bw = st * 0.55;
  const Y = (v: number) => h - (v / 100) * h;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} aria-hidden="true">
      <rect x="0" y={Y(t.zt)} width={w} height={Math.max(2, Y(t.zb) - Y(t.zt))} fill="var(--lavender)" opacity=".2" />
      {t.bars.map(([o, hi, lo, c], i) => {
        const x = st * (i + 0.5), col = c >= o ? 'var(--profit)' : 'var(--loss)';
        return <g key={i}><line x1={x} x2={x} y1={Y(hi)} y2={Y(lo)} stroke={col} strokeWidth="1" /><rect x={x - bw / 2} y={Y(Math.max(o, c))} width={bw} height={Math.max(1, Math.abs(Y(o) - Y(c)))} fill={col} /></g>;
      })}
    </svg>
  );
}

export default function WeekAtUs({ lastOpen, riskKept, onAlerts }: { lastOpen: OpenTrade | null; riskKept: { kept: number; total: number } | null; onAlerts: () => void }) {
  const [live, setLive] = useState<Live | null>(null);
  const [teaser, setTeaser] = useState<Teaser[] | null>(null);

  useEffect(() => {
    (async () => {
      const [l, t] = await Promise.all([
        supabase.from('lives').select('id, title, scheduled_at').eq('published', true).eq('open_to_all', true)
          .gte('scheduled_at', new Date(Date.now() - 90 * 60e3).toISOString()).order('scheduled_at').limit(1),
        supabase.from('swing_teaser').select('items, week_of').gte('week_of', new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)).order('week_of', { ascending: false }).limit(1),
      ]);
      if (l.data?.[0]) setLive(l.data[0] as Live);
      if (t.data?.[0]) setTeaser((t.data[0].items as Teaser[]).slice(0, 6));
    })();
  }, []);

  const num = (v: number | string | null) => (v === null || v === undefined || v === '' ? null : Number(v));
  const e = lastOpen ? num(lastOpen.entry_price) : null, s = lastOpen ? num(lastOpen.stop_loss) : null, g = lastOpen ? num(lastOpen.target_price) : null;
  const pct = (a: number | null) => (a !== null && e ? ((a / e - 1) * 100) : null);

  if (!live && !teaser && !lastOpen) return null;
  return (
    <div className="week-at-us">
      <div className="section-label" style={{ marginTop: '30px', marginBottom: 4 }}><h2>השבוע אצלנו</h2></div>
      <p className="wau-sub">מתעדכן לבד - מה קורה עכשיו בקהילה</p>

      {live && (
        <div className="wau-card wau-live">
          <span className="wau-tag">לייב פתוח לכולם · בחינם</span>
          <div className="wau-title">{cleanTitle(live.title)}</div>
          <div className="wau-when">{he(live.scheduled_at)}</div>
          <Link href="/lives?src=home_week" className="wau-btn">להירשם ללייב</Link>
        </div>
      )}

      {teaser && teaser.length > 0 && (
        <div className="wau-card wau-watch">
          <span className="wau-tag">סוכן הסווינג</span>
          <div className="wau-title">{teaser.length} מניות על הכוונת</div>
          <div className="wau-when">ירדו לתמיכה חזקה בגרף השבועי - מחכות לפריצה</div>
          <div className="wau-grid">
            {teaser.map((t, i) => (
              <div key={i} className="wau-mini"><div className="wau-sector">{t.sector}</div><Mini t={t} /></div>
            ))}
          </div>
          <button type="button" className="wau-btn2" onClick={onAlerts}>להפעיל התראות - לדעת כשאחת נכנסת לתיק</button>
        </div>
      )}

      {lastOpen && e !== null && s !== null && (
        <div className="wau-card wau-trade">
          <span className="wau-tag">העסקה האחרונה שנפתחה</span>
          <div className="wau-title"><b className="trade-symbol blurred">{lastOpen.symbol}</b> · נפתחה {new Date(lastOpen.opened_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })}</div>
          <div className="wau-row">
            <div className="wau-k"><div className="l">כניסה</div><div className="v">{e.toFixed(2)}</div></div>
            <div className="wau-k"><div className="l">סטופ</div><div className="v">{s.toFixed(2)}</div><div className="p loss">{pct(s)?.toFixed(1)}%</div></div>
            {g !== null && <div className="wau-k"><div className="l">יעד</div><div className="v">{g.toFixed(2)}</div><div className="p profit">+{pct(g)?.toFixed(1)}%</div></div>}
          </div>
          <p className="wau-note">הכניסה, הסטופ והיעד נקבעים לפני שנכנסים - לא אחרי.</p>
          <Link className="teaser-cta" href="/portfolio">התיק המלא, כולל ההפסדים ←</Link>
          {riskKept && riskKept.total >= 10 && riskKept.kept / riskKept.total >= 0.85 && (
            <p className="wau-risk">ב-{riskKept.kept} מתוך {riskKept.total} העסקאות שנסגרו בשנה האחרונה, ההפסד לא עבר את הסיכון שנקבע מראש</p>
          )}
          <div style={{ marginTop: '8px' }}><TradeDisclaimer /></div>
        </div>
      )}
    </div>
  );
}
