'use client';

import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  INSTRUMENTS, SETUP_OPTIONS, EMOTION_OPTIONS, MENTAL_TAGS, STRESS_LABEL, STYLE_LABEL, computeTradeNumbers, fmtR, fmtUsd, type MentoringTrade, type TradeStyle,
} from '@/lib/mentoring';

function num(v: string): number | null {
  if (v.trim() === '') return null;
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function str(v: number | null | undefined) {
  return v == null ? '' : String(v);
}

export default function TradeForm({
  userId, defaultInstrument, defaultStyle, riskLimit, initial, onSaved, onCancel,
}: {
  userId: string;
  riskLimit?: number | null;
  defaultInstrument?: string;
  defaultStyle?: TradeStyle;
  initial?: MentoringTrade | null;
  onSaved: (trade: MentoringTrade, isNew: boolean) => void;
  onCancel: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [tradeStyle, setTradeStyle] = useState<TradeStyle>(initial?.trade_style || defaultStyle || 'swing');
  const [tradedAt, setTradedAt] = useState(initial?.traded_at || today);
  const [closedAt, setClosedAt] = useState(initial?.closed_at || '');
  const FUTURES = ['MNQ', 'NQ', 'MES', 'ES', 'MGC'];
  const initialInstrument = initial?.instrument || defaultInstrument || 'MNQ';
  // מניה נשמרת עם הסימול שלה (MSFT וכו'); 'STOCK' = מניה בלי סימול
  const [instrument, setInstrument] = useState(FUTURES.includes(initialInstrument) ? initialInstrument : 'STOCK');
  const [stockSymbol, setStockSymbol] = useState(!FUTURES.includes(initialInstrument) && initialInstrument !== 'STOCK' ? initialInstrument : '');
  const [direction, setDirection] = useState<'long' | 'short'>(initial?.direction || 'long');
  const [contracts, setContracts] = useState(str(initial?.contracts ?? 1));
  const [entry, setEntry] = useState(str(initial?.entry_price));
  const [stop, setStop] = useState(str(initial?.stop_price));
  const [target, setTarget] = useState(str(initial?.target_price));
  const [exit, setExit] = useState(str(initial?.exit_price));
  const [setup, setSetup] = useState(initial?.setup || '');
  const [entryReason, setEntryReason] = useState(initial?.entry_reason || '');
  const [exitReason, setExitReason] = useState(initial?.exit_reason || '');
  const [followedPlan, setFollowedPlan] = useState<boolean | null>(initial?.followed_plan ?? null);
  const [emotion, setEmotion] = useState(initial?.emotion || '');
  const [discipline, setDiscipline] = useState<number | null>(initial?.discipline_score ?? null);
  const [lesson, setLesson] = useState(initial?.lesson_learned || '');
  const [mentalTags, setMentalTags] = useState<string[]>(initial?.mental_tags || []);
  const [mentalNote, setMentalNote] = useState(initial?.mental_note || '');
  const [stress, setStress] = useState<number | null>(initial?.stress_level ?? null);
  const [entryTime, setEntryTime] = useState((initial?.entry_time || '').slice(0, 5));
  const [existingCharts, setExistingCharts] = useState<string[]>(initial?.chart_paths || []);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const calc = useMemo(() => computeTradeNumbers({
    instrument, direction, contracts: num(contracts) || 1, entry: num(entry), stop: num(stop), exit: num(exit),
  }), [instrument, direction, contracts, entry, stop, exit]);

  const instrumentMeta = INSTRUMENTS.find((i) => i.code === instrument);
  // מחשבון גודל פוזיציה לפי הסיכון הקבוע: סיכון ÷ (מרחק לסטופ × שווי נקודה) = כמות
  const perUnitRisk = num(entry) != null && num(stop) != null ? Math.abs((num(entry) as number) - (num(stop) as number)) * (instrumentMeta?.pointValue ?? 1) : null;
  const suggested = riskLimit && perUnitRisk ? Math.floor(riskLimit / perUnitRisk) : null;
  const actualRisk = perUnitRisk != null ? Math.round(perUnitRisk * (num(contracts) || 1)) : null;
  const overRisk = !!riskLimit && actualRisk != null && actualRisk > riskLimit * 1.1;
  const sizeLabel = instrument === 'STOCK' ? 'כמות מניות' : 'חוזים';

  async function save() {
    setError('');
    if (num(entry) == null) { setError('חסר מחיר כניסה'); return; }
    if (!entryReason.trim()) { setError('חסר משפט אחד על למה נכנסת - זה הדבר הכי חשוב לניתוח'); return; }
    if (followedPlan == null) { setError('נשאר לסמן אם עמדת בתוכנית'); return; }
    if (stress == null) { setError('נשאר לסמן ברמת הלחץ איך היה לך בעסקה'); return; }
    if (existingCharts.length + files.length > 3) { setError('עד 3 צילומי גרף לעסקה'); return; }

    setSaving(true);

    const uploaded: string[] = [];
    for (const f of files) {
      const ext = (f.name.split('.').pop() || 'png').toLowerCase();
      const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage.from('mentoring').upload(path, f, { contentType: f.type, upsert: false });
      if (upErr) { setSaving(false); setError('העלאת התמונה נכשלה - אפשר לנסות תמונה קטנה יותר (עד 8MB)'); return; }
      uploaded.push(path);
    }

    const row = {
      student_id: userId,
      trade_style: tradeStyle,
      traded_at: tradedAt,
      // תוך-יומי נסגר באותו יום; סווינג - תאריך היציאה שהוזן, או ריק כל עוד העסקה פתוחה
      closed_at: num(exit) == null ? null : tradeStyle === 'intraday' ? tradedAt : (closedAt || today),
      instrument: instrument === 'STOCK' ? (stockSymbol.trim().toUpperCase() || 'STOCK') : instrument,
      direction,
      contracts: num(contracts) || 1,
      entry_price: num(entry),
      stop_price: num(stop),
      target_price: num(target),
      exit_price: num(exit),
      pnl_usd: calc.pnl,
      r_multiple: calc.r,
      setup: setup || null,
      entry_reason: entryReason.trim() || null,
      exit_reason: exitReason.trim() || null,
      followed_plan: followedPlan,
      emotion: emotion || null,
      discipline_score: discipline,
      lesson_learned: lesson.trim() || null,
      mental_tags: mentalTags,
      mental_note: mentalNote.trim() || null,
      stress_level: stress,
      entry_time: tradeStyle === 'intraday' && entryTime ? entryTime : null,
      chart_paths: [...existingCharts, ...uploaded],
    };

    const query = initial
      ? supabase.from('mentoring_trades').update(row).eq('id', initial.id).select().single()
      : supabase.from('mentoring_trades').insert(row).select().single();
    const { data, error: dbErr } = await query;
    setSaving(false);

    if (dbErr || !data) { setError('השמירה נכשלה, אפשר לנסות שוב'); return; }
    onSaved(data as MentoringTrade, !initial);
  }

  return (
    <div className="mt-form">
      <h3>{initial ? 'עריכת עסקה' : 'עסקה חדשה ביומן'}</h3>

      <div className="mt-pills" style={{ marginBottom: 4 }}>
        {(Object.keys(STYLE_LABEL) as TradeStyle[]).map((st) => (
          <button key={st} type="button" className={`mt-pill${tradeStyle === st ? ' on' : ''}`} onClick={() => setTradeStyle(st)}>{STYLE_LABEL[st]}</button>
        ))}
      </div>

      <div className="mt-row">
        <div>
          <label className="mt-label">{tradeStyle === 'swing' ? 'תאריך כניסה' : 'תאריך'}</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="mt-input" type="date" value={tradedAt} max={today} onChange={(e) => setTradedAt(e.target.value)} />
            {tradeStyle === 'intraday' && (
              <input className="mt-input" style={{ maxWidth: 110 }} type="time" aria-label="שעת כניסה" value={entryTime} onChange={(e) => setEntryTime(e.target.value)} />
            )}
          </div>
        </div>
        <div>
          <label className="mt-label">כיוון</label>
          <div className="mt-pills">
            <button type="button" className={`mt-pill${direction === 'long' ? ' on green' : ''}`} onClick={() => setDirection('long')}>לונג ↑</button>
            <button type="button" className={`mt-pill${direction === 'short' ? ' on red' : ''}`} onClick={() => setDirection('short')}>שורט ↓</button>
          </div>
        </div>
      </div>

      <label className="mt-label">מה נסחר</label>
      <div className="mt-pills">
        {INSTRUMENTS.map((i) => (
          <button key={i.code} type="button" className={`mt-pill${instrument === i.code ? ' on' : ''}`} onClick={() => setInstrument(i.code)}>{i.label}</button>
        ))}
      </div>

      {instrument === 'STOCK' && (
        <input className="mt-input" style={{ marginTop: 8, direction: 'ltr', textAlign: 'right', textTransform: 'uppercase' }} value={stockSymbol} onChange={(e) => setStockSymbol(e.target.value)} placeholder="סימול המניה, למשל MSFT" />
      )}

      <div className="mt-row3" style={{ marginTop: 4 }}>
        <div><label className="mt-label">{sizeLabel}</label><input className="mt-input" type="number" inputMode="decimal" value={contracts} onChange={(e) => setContracts(e.target.value)} /></div>
        <div><label className="mt-label">כניסה</label><input className="mt-input" type="number" inputMode="decimal" value={entry} onChange={(e) => setEntry(e.target.value)} /></div>
        <div><label className="mt-label">סטופ</label><input className="mt-input" type="number" inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} /></div>
      </div>
      <div className="mt-row">
        <div><label className="mt-label">יעד מתוכנן</label><input className="mt-input" type="number" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></div>
        <div><label className="mt-label">יציאה בפועל</label><input className="mt-input" type="number" inputMode="decimal" value={exit} onChange={(e) => setExit(e.target.value)} placeholder={tradeStyle === 'swing' ? 'ריק = עדיין פתוחה' : ''} /></div>
      </div>
      {tradeStyle === 'swing' && num(exit) != null && (
        <div><label className="mt-label">תאריך יציאה</label><input className="mt-input" type="date" value={closedAt || today} min={tradedAt} max={today} onChange={(e) => setClosedAt(e.target.value)} /></div>
      )}
      {tradeStyle === 'swing' && num(exit) == null && (
        <div className="mt-sub" style={{ marginTop: 8 }}>עסקה פתוחה - אפשר לשמור עכשיו ולהוסיף את היציאה כשתיסגר (עריכה בכרטיס העסקה)</div>
      )}

      {riskLimit && perUnitRisk ? (
        <div className={`mt-sizer${overRisk ? ' over' : ''}`} aria-live="polite">
          <span>
            {overRisk ? '⚠️ ' : '🛡️ '}
            סיכון בעסקה: <b>${actualRisk}</b> מתוך <b>${riskLimit}</b>
            {suggested != null && <> · לפי הסטופ: <b>{suggested}</b> {instrument === 'STOCK' ? 'מניות' : 'חוזים'}</>}
          </span>
          {suggested != null && suggested > 0 && String(suggested) !== contracts && (
            <button type="button" className="mt-btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setContracts(String(suggested))}>להשתמש ב-{suggested}</button>
          )}
          {suggested === 0 && <span style={{ color: 'var(--loss)' }}>הסטופ רחוק מדי לסיכון שקבעת - אפילו יחידה אחת חורגת</span>}
        </div>
      ) : null}

      <div className="mt-calc" aria-live="polite">
        <div><span>רווח/הפסד</span><b style={{ color: calc.pnl == null ? undefined : calc.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtUsd(calc.pnl)}</b></div>
        <div><span>R</span><b>{fmtR(calc.r)}</b></div>
        <div><span>שווי נקודה</span><b>${instrumentMeta?.pointValue ?? 1}</b></div>
      </div>

      <div className="mt-form-sec">📈 הצד הטכני</div>

      <label className="mt-label">סטאפ</label>
      <div className="mt-pills">
        {SETUP_OPTIONS.map((s) => (
          <button key={s} type="button" className={`mt-pill${setup === s ? ' on' : ''}`} onClick={() => setSetup(setup === s ? '' : s)}>{s}</button>
        ))}
      </div>

      <label className="mt-label">למה נכנסתי? *</label>
      <textarea className="mt-textarea" value={entryReason} onChange={(e) => setEntryReason(e.target.value)} placeholder="מה ראיתי בגרף שגרם לי להיכנס" />

      <label className="mt-label">{tradeStyle === 'swing' && num(exit) == null ? 'איך מנהלים את העסקה? (סטופ נגרר, יעדים)' : 'למה יצאתי?'}</label>
      <textarea className="mt-textarea" style={{ minHeight: 56 }} value={exitReason} onChange={(e) => setExitReason(e.target.value)} placeholder="סטופ / יעד / יציאה ידנית - ולמה" />

      <label className="mt-label">עמדתי בתוכנית? *</label>
      <div className="mt-pills">
        <button type="button" className={`mt-pill${followedPlan === true ? ' on green' : ''}`} onClick={() => setFollowedPlan(true)}>✅ כן, לפי התוכנית</button>
        <button type="button" className={`mt-pill${followedPlan === false ? ' on red' : ''}`} onClick={() => setFollowedPlan(false)}>❌ לא</button>
      </div>

      <div className="mt-form-sec">🧠 הצד המנטלי</div>
      <p className="mt-sub" style={{ margin: '2px 0 0' }}>החלק הזה חשוב לא פחות מהגרף - ככה רואים דפוסים ועובדים עליהם.</p>

      <label className="mt-label">איך הרגשתי לפני הכניסה</label>
      <div className="mt-pills">
        {EMOTION_OPTIONS.map((em) => (
          <button key={em} type="button" className={`mt-pill${emotion === em ? ' on' : ''}`} onClick={() => setEmotion(emotion === em ? '' : em)}>{em}</button>
        ))}
      </div>

      <label className="mt-label">כמה לחץ הרגשתי בזמן העסקה? *</label>
      <div className="mt-stress">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={`mt-stress-b s${n}${stress === n ? ' on' : ''}`} onClick={() => setStress(n)} aria-label={STRESS_LABEL[n]}>{n}</button>
        ))}
        <span className="mt-sub">{stress ? STRESS_LABEL[stress] : '1 = רגוע לגמרי · 5 = מאוד לחוץ'}</span>
      </div>

      <label className="mt-label">מה קרה לי בראש (אפשר כמה)</label>
      <div className="mt-pills">
        {MENTAL_TAGS.map((m) => {
          const on = mentalTags.includes(m.label);
          return (
            <button key={m.label} type="button" className={`mt-pill${on ? ` on ${m.tone === 'good' ? 'green' : 'red'}` : ''}`}
              onClick={() => setMentalTags(on ? mentalTags.filter((x) => x !== m.label) : [...mentalTags, m.label])}>{m.label}</button>
          );
        })}
      </div>

      <label className="mt-label">במילים שלי - מה עבר לי בראש</label>
      <textarea className="mt-textarea" style={{ minHeight: 64 }} value={mentalNote} onChange={(e) => setMentalNote(e.target.value)} placeholder="מחשבות, פחדים, מה הרגשתי כשהמחיר התקרב לסטופ או ליעד, מה עזר לי להירגע" />

      <label className="mt-label">ציון משמעת עצמי</label>
      <div className="mt-pills">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={`mt-pill${discipline === n ? ' on' : ''}`} style={{ minWidth: 42 }} onClick={() => setDiscipline(n)}>{n}</button>
        ))}
      </div>

      <label className="mt-label">מה לקחתי מהעסקה הזו?</label>
      <textarea className="mt-textarea" style={{ minHeight: 56 }} value={lesson} onChange={(e) => setLesson(e.target.value)} />

      <label className="mt-label">צילומי גרף (עד 3) - כניסה ויציאה</label>
      {existingCharts.length > 0 && (
        <div className="mt-pills" style={{ marginBottom: 8 }}>
          {existingCharts.map((p, i) => (
            <button key={p} type="button" className="mt-pill on" onClick={() => setExistingCharts(existingCharts.filter((x) => x !== p))}>תמונה {i + 1} ✕</button>
          ))}
        </div>
      )}
      <input
        className="mt-input"
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 3))}
      />

      {error && <p style={{ color: 'var(--loss)', fontSize: 13, marginTop: 12 }}>{error}</p>}

      <div className="mt-actions">
        <button className="btn-primary" style={{ flex: 1 }} onClick={save} disabled={saving}>{saving ? 'שומרים...' : initial ? 'שמירת שינויים' : 'שליחה לשירן'}</button>
        <button className="mt-btn-ghost" onClick={onCancel} disabled={saving}>ביטול</button>
      </div>
    </div>
  );
}
