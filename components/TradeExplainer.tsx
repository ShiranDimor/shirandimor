'use client';

import { useEffect, useState } from 'react';

// "מה זה אומר בשבילי?" מתחת לכל עסקה פתוחה (שירן 3.12): הסבר פשוט למי שחדש - הסימבול, הכיוון,
// סוגי הפקודות, וחישוב כמות מניות לפי גודל התיק והסיכון. בכוונה כללי ולא לפי ברוקר (שירן: "אם
// תהיה טעות הם יאשימו אותי") - ועם הבהרה שזה לא המלצה אישית
type Props = {
  symbol: string;
  direction: 'long' | 'short' | string;
  entry: number;
  stop: number;
  target: number | null;
  maxEntry: number | null;
  halfSize: boolean;
};

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function TradeExplainer({ symbol, direction, entry, stop, target, maxEntry, halfSize }: Props) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState('');
  const [riskPct, setRiskPct] = useState('1');

  useEffect(() => {
    try {
      setSize(localStorage.getItem('sd_calc_size') || '');
      setRiskPct(localStorage.getItem('sd_calc_risk') || '1');
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { try { if (size) localStorage.setItem('sd_calc_size', size); localStorage.setItem('sd_calc_risk', riskPct); } catch { /* ignore */ } }, [size, riskPct]);

  const isLong = direction === 'long';
  const perShareRisk = Math.abs(entry - stop);
  const portfolio = Number(size.replace(/[^\d.]/g, ''));
  const pct = Number(riskPct);
  let shares = 0;
  if (portfolio > 0 && pct > 0 && perShareRisk > 0) {
    shares = Math.floor((portfolio * pct / 100) / perShareRisk);
    if (halfSize) shares = Math.floor(shares / 2);
    shares = Math.min(shares, Math.floor(portfolio / entry));
  }

  const h: React.CSSProperties = { fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)', margin: '12px 0 4px' };
  const p: React.CSSProperties = { fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.6 };
  const inp: React.CSSProperties = { width: '100%', background: 'var(--bg-void)', border: '1px solid var(--border-hairline-strong)', borderRadius: '8px', padding: '8px 10px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '13px' };

  return (
    <div style={{ marginTop: '10px' }}>
      <button type="button" onClick={() => setOpen(!open)}
        style={{ background: 'none', border: '1px solid var(--border-hairline-strong)', borderRadius: '999px', padding: '6px 12px', color: 'var(--text-secondary)', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>
        {open ? 'סגירה ⌃' : 'מה זה אומר בשבילי? ⌄'}
      </button>
      {open && (
        <div style={{ background: 'var(--bg-surface-raised)', border: '1px solid var(--border-hairline)', borderRadius: '12px', padding: '4px 14px 14px', marginTop: '8px' }}>
          <div style={h}>הסימבול: {symbol}</div>
          <p style={p}>זה הקיצור של המניה בבורסה. מקלידים אותו בחיפוש בפלטפורמה שלך כדי למצוא את המניה.</p>

          <div style={h}>הכיוון: {isLong ? 'LONG - קנייה' : 'SHORT - מכירה בחסר'}</div>
          <p style={p}>{isLong ? 'קונים את המניה ומרוויחים אם המחיר עולה.' : 'מוכרים מניה ששאולה מהברוקר ומרוויחים אם המחיר יורד. שורט מתאים למי שכבר מכיר/ה את זה - אפשר גם פשוט לעקוב.'}</p>

          <div style={h}>הפקודות</div>
          <p style={p}>
            <b>כניסה (${fmt(entry)}{maxEntry ? ` עד $${fmt(maxEntry)}` : ''}):</b> פקודת <b>לימיט (Limit)</b> - קובעים מחיר, והפקודה מתבצעת רק במחיר הזה או טוב ממנו. {maxEntry ? 'אם המחיר כבר עבר את "כניסה עד מחיר" - לא רודפים אחריו.' : 'לא רודפים אחרי המחיר אם הוא כבר ברח.'}<br />
            <b>סטופ (${fmt(stop)}):</b> פקודת <b>סטופ (Stop)</b> - {isLong ? 'מכירה' : 'קנייה חזרה'} אוטומטית אם המחיר מגיע לשם. ככה ההפסד קטן ומתוכנן מראש. שמים אותה מיד אחרי הכניסה.<br />
            {target !== null && <><b>יעד (${fmt(target)}):</b> פקודת <b>לימיט</b> ל{isLong ? 'מכירה' : 'קנייה חזרה'} במחיר היעד, או מעקב ויציאה כשאני מעדכנת.</>}
          </p>

          <div style={h}>כמה מניות?</div>
          <p style={p}>הכמות נקבעת לפי כמה כסף מוכנים להפסיד אם הסטופ נתפס - לא לפי כמה כסף יש.</p>
          <div style={{ display: 'flex', gap: '8px', margin: '8px 0' }}>
            <label style={{ flex: 2, fontSize: '11px', color: 'var(--text-tertiary)' }}>גודל התיק שלי ($)
              <input style={inp} inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} placeholder="למשל 10000" />
            </label>
            <label style={{ flex: 1, fontSize: '11px', color: 'var(--text-tertiary)' }}>סיכון לעסקה (%)
              <input style={inp} inputMode="decimal" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} />
            </label>
          </div>
          {shares > 0 ? (
            <p style={{ ...p, color: 'var(--text-primary)' }}>
              <b>{shares} מניות</b> · אם הסטופ נתפס: הפסד של כ-${fmt(shares * perShareRisk)} · עלות: כ-${fmt(shares * entry)}
              {halfSize && <><br /><span style={{ color: 'var(--lavender)' }}>בעסקה הזו אני בחצי כמות, אז החישוב כבר מחולק ב-2.</span></>}
            </p>
          ) : (
            <p style={{ ...p, color: 'var(--text-tertiary)' }}>מכניסים גודל תיק ורואים את החישוב. הסיכון בדולרים לכל מניה כאן: ${fmt(perShareRisk)}.</p>
          )}

          <p style={{ fontSize: '10.5px', color: 'var(--text-tertiary)', lineHeight: 1.5, marginTop: '10px' }}>
            זה הסבר כללי, לא המלצה אישית ולא הוראה לביצוע. כל אחד/ת מחליט/ה ואחראי/ת על המסחר שלו/ה, ובודק/ת את הפקודה בפלטפורמה לפני ששולחים.
          </p>
        </div>
      )}
    </div>
  );
}
