'use client';

// מחשבון גודל פוזיציה לאזור האישי של המנויים.
// הכמות = סיכון לעסקה ÷ המרחק מהכניסה לסטופ. עובד גם ללונג וגם לשורט (לפי איפה הסטופ).
// הסיכון וגודל החשבון נשמרים בדפדפן של המנוי בלבד (localStorage) כדי שלא יצטרך להקליד כל פעם.
import { useEffect, useState } from 'react';

// רק מספרים - כרום מילא פעם את המייל בשדה "יעד" (השלמה אוטומטית), אז מסננים כל תו שאינו ספרה/נקודה/פסיק
const onlyNum = (v: string) => v.replace(/[^\d.,]/g, '');

const KEY = 'posCalc.v1';
const n = (s: string) => { const v = parseFloat(s.replace(/,/g, '')); return isFinite(v) ? v : NaN; };
const usd = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;

export default function PositionCalculator() {
  const [mode, setMode] = useState<'usd' | 'pct'>('usd');
  const [account, setAccount] = useState('');
  const [riskUsd, setRiskUsd] = useState('200');
  const [riskPct, setRiskPct] = useState('1');
  const [entry, setEntry] = useState('');
  const [stop, setStop] = useState('');
  const [target, setTarget] = useState('');

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) { setMode(s.mode || 'usd'); setAccount(s.account || ''); setRiskUsd(s.riskUsd || '200'); setRiskPct(s.riskPct || '1'); }
    } catch { /* אין גישה לאחסון - ממשיכים בלי */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ mode, account, riskUsd, riskPct })); } catch { /* */ }
  }, [mode, account, riskUsd, riskPct]);

  const acc = n(account);
  const risk = mode === 'usd' ? n(riskUsd) : (acc * n(riskPct)) / 100;
  const e = n(entry), s = n(stop), t = n(target);
  const dist = Math.abs(e - s);
  const ready = risk > 0 && e > 0 && s > 0 && dist > 0;
  const short = ready && s > e;
  const shares = ready ? Math.floor(risk / dist) : 0;
  const value = shares * e;
  const realRisk = shares * dist;
  const tOk = ready && t > 0 && (short ? t < e : t > e);
  const reward = tOk ? shares * Math.abs(t - e) : 0;
  const rr = tOk ? Math.abs(t - e) / dist : 0;
  const stopPct = ready ? (dist / e) * 100 : 0;

  const warn: string[] = [];
  if (ready && shares === 0) warn.push('הסטופ רחוק מדי בשביל הסיכון שבחרת - אפילו מניה אחת עוברת אותו.');
  if (ready && acc > 0 && value > acc) warn.push(`שווי הפוזיציה (${usd(value)}) גדול מהחשבון. צריך סטופ קרוב יותר או סיכון קטן יותר.`);
  if (ready && t > 0 && !tOk) warn.push(short ? 'בשורט היעד צריך להיות מתחת למחיר הכניסה.' : 'בלונג היעד צריך להיות מעל מחיר הכניסה.');
  if (tOk && rr < 2) warn.push(`יחס סיכון/סיכוי של 1:${rr.toFixed(1)} - נמוך מ-1:2.`);

  return (
    <section className="pc">
      <div className="pc-h">
        <div>
          <div className="pc-title">🧮 מחשבון גודל פוזיציה</div>
          <div className="pc-sub">כמה מניות לקנות כדי שהסטופ יעלה לך בדיוק את הסיכון שקבעת</div>
        </div>
      </div>

      <div className="pc-tabs" role="tablist">
        <button className={mode === 'usd' ? 'on' : ''} onClick={() => setMode('usd')}>סיכון קבוע ב-$</button>
        <button className={mode === 'pct' ? 'on' : ''} onClick={() => setMode('pct')}>% מהחשבון</button>
      </div>

      <div className="pc-grid">
        {mode === 'usd' ? (
          <label className="pc-f"><span>סיכון לעסקה</span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-riskusd" value={riskUsd} onChange={(ev) => setRiskUsd(onlyNum(ev.target.value))} placeholder="200" /><i>$</i></div></label>
        ) : (<>
          <label className="pc-f"><span>גודל החשבון</span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-account" value={account} onChange={(ev) => setAccount(onlyNum(ev.target.value))} placeholder="20,000" /><i>$</i></div></label>
          <label className="pc-f"><span>סיכון לעסקה</span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-riskpct" value={riskPct} onChange={(ev) => setRiskPct(onlyNum(ev.target.value))} placeholder="1" /><i>%</i></div></label>
        </>)}
        <label className="pc-f"><span>מחיר כניסה</span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-entry" value={entry} onChange={(ev) => setEntry(onlyNum(ev.target.value))} placeholder="127.30" /><i>$</i></div></label>
        <label className="pc-f"><span>סטופ לוס</span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-stop" value={stop} onChange={(ev) => setStop(onlyNum(ev.target.value))} placeholder="121.00" /><i>$</i></div></label>
        <label className="pc-f"><span>יעד <em>(לא חובה)</em></span><div className="pc-in"><input inputMode="decimal" autoComplete="off" name="pc-target" value={target} onChange={(ev) => setTarget(onlyNum(ev.target.value))} placeholder="145.00" /><i>$</i></div></label>
      </div>

      <div className={`pc-res ${ready ? '' : 'empty'}`}>
        <div className="pc-main">
          <span>כמות מניות {ready ? (short ? '· שורט' : '· לונג') : ''}</span>
          <b>{ready ? shares.toLocaleString('en-US') : '—'}</b>
        </div>
        <div className="pc-stats">
          <div><span>שווי הפוזיציה</span><b>{ready ? usd(value) : '—'}</b>{ready && acc > 0 && <em>{Math.round((value / acc) * 100)}% מהחשבון</em>}</div>
          <div><span>הפסד אם נגע בסטופ</span><b className="loss">{ready ? `−${usd(realRisk)}` : '—'}</b>{ready && <em>{stopPct.toFixed(1)}% מהכניסה</em>}</div>
          <div><span>רווח ביעד</span><b className="profit">{tOk ? `+${usd(reward)}` : '—'}</b>{tOk && <em>יחס 1:{rr.toFixed(1)}</em>}</div>
        </div>
        {tOk && (
          <div className="pc-rr" aria-hidden>
            <i className="r" style={{ flex: 1 }} /><i className="g" style={{ flex: Math.min(rr, 6) }} />
          </div>
        )}
      </div>

      {warn.map((w) => <div key={w} className="pc-warn">⚠️ {w}</div>)}
      <p className="pc-note">החישוב: סיכון ÷ (כניסה − סטופ), מעוגל כלפי מטה. הסיכון שלך נשמר רק בדפדפן הזה.</p>
    </section>
  );
}
