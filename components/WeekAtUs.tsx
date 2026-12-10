'use client';

// "השבוע אצלנו" - בדף הבית למבקרים, במקום בועות התשואה החודשית (שירן 10.12: "לידים חדשים נכנסים ורואים
// את החודשים של התיק שלי ולצערי הוא לא מזהיר... תשנה איך שאתה חושב שהכי ימיר ומושך את העין").
// שלושה כרטיסים שמתחלפים לבד ולא תלויים בחודש טוב או רע: הלייב הפתוח הבא (הרשמה), מניות על הכוונת
// מסוכן הסווינג (בלי סימבולים ובלי מחירים - טבלה ציבורית swing_teaser), והעסקה האחרונה שנפתחה עם
// כניסה/סטופ/יעד שנקבעו מראש. התיק המלא - כולל ההפסדים - נשאר בלחיצה אחת.
// גרסה 2 (שירן 10.12: "תחשוב על לידים שנכנסים ותוך כמה שניות מחליטים"): העסקה מוצגת ראשונה כהתראת
// טלפון - כי זה המוצר עצמו ומובן בשנייה; ספירה לאחור ללייב; 3 גרפים גדולים במקום 6 קטנים; וסגירה
// עם שתי דרכים להצטרף (₪1 או התראות בחינם).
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
  const w = 200, h = 84, n = t.bars.length, st = w / n, bw = st * 0.55;
  const Y = (v: number) => h - (v / 100) * h;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y={Y(t.zt)} width={w} height={Math.max(2, Y(t.zb) - Y(t.zt))} fill="var(--lavender)" opacity=".22" />
      <line x1="0" x2={w} y1={Y(t.zt)} y2={Y(t.zt)} stroke="var(--lavender)" strokeWidth="1" strokeDasharray="4 3" opacity=".8" />
      {t.bars.map(([o, hi, lo, c], i) => {
        const x = st * (i + 0.5), col = c >= o ? 'var(--profit)' : 'var(--loss)';
        return <g key={i}><line x1={x} x2={x} y1={Y(hi)} y2={Y(lo)} stroke={col} strokeWidth="1" /><rect x={x - bw / 2} y={Y(Math.max(o, c))} width={bw} height={Math.max(1, Math.abs(Y(o) - Y(c)))} fill={col} /></g>;
      })}
    </svg>
  );
}

const ago = (iso: string) => {
  const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const days = Math.round((Date.parse(key(new Date())) - Date.parse(key(new Date(iso)))) / 864e5);
  return days <= 0 ? 'היום' : days === 1 ? 'אתמול' : `לפני ${days} ימים`;
};
const countdown = (iso: string) => {
  const m = Math.round((Date.parse(iso) - Date.now()) / 60e3);
  if (m <= 0) return 'משודר עכשיו';
  if (m < 60) return `מתחיל בעוד ${m} דקות`;
  if (m < 48 * 60) { const h = Math.round(m / 60); return h === 1 ? 'מתחיל בעוד שעה' : h === 2 ? 'מתחיל בעוד שעתיים' : `מתחיל בעוד ${h} שעות`; }
  return null;
};

export default function WeekAtUs({ lastOpen, riskKept, onAlerts }: { lastOpen: OpenTrade | null; riskKept: { kept: number; total: number } | null; onAlerts: () => void }) {
  const [live, setLive] = useState<Live | null>(null);
  const [teaser, setTeaser] = useState<Teaser[] | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    (async () => {
      const [l, t] = await Promise.all([
        supabase.from('lives').select('id, title, scheduled_at').eq('published', true).eq('open_to_all', true)
          .gte('scheduled_at', new Date(Date.now() - 90 * 60e3).toISOString()).order('scheduled_at').limit(1),
        supabase.from('swing_teaser').select('items, week_of').gte('week_of', new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)).order('week_of', { ascending: false }).limit(1),
      ]);
      if (l.data?.[0]) setLive(l.data[0] as Live);
      if (t.data?.[0]) setTeaser(t.data[0].items as Teaser[]);
    })();
    const iv = setInterval(() => tick((x) => x + 1), 60e3);
    return () => clearInterval(iv);
  }, []);

  const num = (v: number | string | null) => (v === null || v === undefined || v === '' ? null : Number(v));
  const e = lastOpen ? num(lastOpen.entry_price) : null, s = lastOpen ? num(lastOpen.stop_loss) : null, g = lastOpen ? num(lastOpen.target_price) : null;
  const pct = (a: number | null) => (a !== null && e ? ((a / e - 1) * 100) : null);
  const shown = teaser ? teaser.slice(0, 3) : [];
  const more = teaser ? teaser.length - shown.length : 0;
  const cd = live ? countdown(live.scheduled_at) : null;

  if (!live && !teaser && !lastOpen) return null;
  return (
    <div className="week-at-us">
      <div className="wau-head">
        <h2>השבוע אצלנו</h2>
        <span className="wau-pulse"><i />מתעדכן עכשיו</span>
      </div>
      <p className="wau-sub">ככה זה נראה אצל המנויים: כל עסקה שאני פותחת מגיעה לטלפון בזמן אמת.</p>

      {lastOpen && e !== null && s !== null && (
        <div className="wau-card wau-trade">
          <div className="wau-push">
            <img src="/icons/icon-192.png" alt="" width={36} height={36} />
            <div className="wau-push-txt">
              <div className="wau-push-top"><span>שירן דימור</span><span>{ago(lastOpen.opened_at)}</span></div>
              <div className="wau-push-title">🆕 עסקה חדשה נפתחה בתיק</div>
              <div className="wau-push-body"><b className="trade-symbol blurred">{lastOpen.symbol}</b> · כניסה {e.toFixed(2)} · סטופ {s.toFixed(2)}{g !== null ? ` · יעד ${g.toFixed(2)}` : ''}</div>
            </div>
          </div>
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

      {live && (
        <div className="wau-card wau-live">
          <div className="wau-live-top">
            <span className="wau-tag">לייב פתוח לכולם · בחינם</span>
            {cd && <span className="wau-cd">{cd}</span>}
          </div>
          <div className="wau-title">{cleanTitle(live.title)}</div>
          <div className="wau-when">{he(live.scheduled_at)} · סוחרים יחד בזמן אמת, אפשר לשאול הכול</div>
          <Link href="/lives?from=home_week" className="wau-btn">לשמור לי מקום בלייב</Link>
        </div>
      )}

      {shown.length > 0 && (
        <div className="wau-card wau-watch">
          <span className="wau-tag">על הכוונת השבוע</span>
          <div className="wau-title">{teaser!.length} מניות מחכות לפריצה</div>
          <div className="wau-when">ירדו לאזור תמיכה חזק בגרף השבועי (הפס הצהוב). כשאחת נכנסת לתיק - ההתראה יוצאת.</div>
          <div className="wau-grid">
            {shown.map((t, i) => (
              <div key={i} className="wau-mini"><div className="wau-sector">{t.sector}</div><Mini t={t} /></div>
            ))}
          </div>
          {more > 0 && <div className="wau-more">ועוד {more} במעקב</div>}
        </div>
      )}

      <div className="wau-close">
        <div className="wau-close-t">רוצים לקבל את ההתראה הבאה בזמן אמת?</div>
        <Link href="/subscribe?from=home_week" className="wau-btn">חודש ראשון מלא ב-₪1 ←</Link>
        <button type="button" className="wau-link" onClick={onAlerts}>או בחינם: התראה לטלפון כשנפתחת עסקה (בלי הסימבול)</button>
        <div className="wau-fine">בלי התחייבות · ביטול בהודעה אחת</div>
      </div>
    </div>
  );
}
