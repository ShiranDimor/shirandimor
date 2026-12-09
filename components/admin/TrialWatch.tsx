'use client';

// "החודש הראשון ב-₪1" (שירן 8.12) - בראש הלוח: כל מנוי ₪1 עד החיוב הראשון, מה המצב שלו, מה כבר נשלח אליו
// (ממנה ומהאתר), ומי צריך אותה עכשיו - עם ווטסאפ מוכן. ר' lib/trialWatch.ts.
// נוסח: "היי X, מה שלומך?" + שורת ההיכרות, בלי אימוג'י, בלי לוכסנים, כל קישור בשורה משלו.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { GOAL_LABEL } from '@/lib/memberGoals';

type Ev = { at: string; who: 'shiran' | 'site'; text: string };
type M = {
  id: string; name: string; firstName: string; phone: string; dayN: number; chargeOn: string; daysLeft: number;
  level: 'green' | 'orange' | 'red'; missing: string[]; good: string[]; isNew: boolean; welcomePending: boolean;
  lastShiran: string | null; events: Ev[]; needsShiran: boolean; why: string; note: string | null; snoozeUntil: string | null;
  pathPassed: number; pathTotal: number; nextStation: string | null; goals: string[]; nextLive: string | null; pushOk: boolean; neverLoggedIn: boolean; notSeenDays: number | null;
  voiceDue?: boolean; voiceDone?: boolean; voicePoint?: string;
};

const SITE = 'shirandimor.com';
const he = (d: string) => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });

// נוסח אישי מהכרטיס שלו (שירן 8.12: "יהיה יותר אישי אם אשלח משהו מהכרטיס האישי שלו - אם התחיל את המסלול
// משהו על זה, אם לא - משהו על זה"): איפה הוא במסלול הסוחר, מה הוא סימן שחשוב לו, התראות, הלייב הבא.
function message(m: M): string {
  // מנוי כבר מכיר אותה - בלי שורת ההיכרות (שירן 8.12)
  const hi = m.firstName ? `היי ${m.firstName}, מה שלומך?` : 'היי, מה שלומך?';
  const lines: string[] = [];
  if (m.neverLoggedIn) {
    lines.push(`ראיתי שעוד לא יצא לך להיכנס לאתר. שם מחכות כל העסקאות הפתוחות עם כניסה, סטופ והסבר, הלייבים ו*מסלול הסוחר שלי*. נכנסים עם המייל שנרשמת איתו:\n\n${SITE}/login`);
  } else if (m.pathPassed >= m.pathTotal) {
    lines.push('ראיתי שסיימת את כל מסלול הסוחר שלי - כל הכבוד! מה הכי עזר לך שם? ויש משהו שהיית רוצה שאעמיק בו?');
  } else if (m.pathPassed > 0) {
    lines.push(`ראיתי שכבר עברת ${m.pathPassed === 1 ? 'תחנה אחת' : `${m.pathPassed} תחנות`} במסלול הסוחר שלי - כל הכבוד!${m.nextStation ? ` התחנה הבאה היא *"${m.nextStation}"*, כמה דקות וממשיכים:` : ''}\n\n${SITE}/path`);
  } else if (m.goals.includes('trades')) {
    lines.push(`סימנת שהכי חשוב לך לקבל את העסקאות ולפעול בעצמך. כל העסקאות הפתוחות מחכות באתר עם כניסה, סטופ והסבר:\n\n${SITE}/portfolio\n\nואם בא לך לוודא שקוראים את ההתראה נכון - התחנה הראשונה במסלול הסוחר שלי מסבירה בדיוק את זה, כמה דקות:\n\n${SITE}/path`);
  } else if (m.goals.includes('lives') && m.nextLive) {
    lines.push(`סימנת שהכי חשוב לך לסחור יחד בלייבים - הלייב הבא הוא ${m.nextLive}, אשמח לראות אותך שם:\n\n${SITE}/lives`);
  } else {
    lines.push(`עוד לא יצא לך להתחיל את *מסלול הסוחר שלי* - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה. התחנה הראשונה לוקחת כמה דקות:\n\n${SITE}/path`);
  }
  if (!m.neverLoggedIn && m.notSeenDays !== null && m.notSeenDays >= 7) lines.push(`ובינתיים נפתחו עסקאות חדשות - הכול מחכה באתר:\n\n${SITE}/portfolio`);
  if (!m.pushOk) lines.push(`ועוד דבר קטן שעושה הבדל גדול - *להפעיל התראות*, ככה כל עסקה שאני פותחת מגיעה ישר לנייד:\n\n${SITE}/alerts`);
  else if (m.missing.includes('ההתראות לא מגיעות לטלפון')) lines.push(`שמתי לב שההתראות לא מגיעות לטלפון שלך בימים האחרונים - שווה להפעיל אותן מחדש, חצי דקה:\n\n${SITE}/alerts`);
  // שירן 8.12: לא מזכירים את החיוב שמתקרב - זה ברור מאליו, ורק מעלה התנגדויות. רק שאלה פתוחה.
  const charge = '\n\nואם משהו חסר לך או לא ברור - פשוט לכתוב לי.';
  return `${hi}\nרציתי לשאול אישית - איך מרגיש לך בקהילה עד עכשיו?\n\n${lines.slice(0, 2).join('\n\n')}${charge}\n\nאשמח לשמוע ממך.`;
}

export default function TrialWatch() {
  const [list, setList] = useState<M[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});

  async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }
  async function load() {
    setErr('');
    const res = await fetch('/api/admin/trial-watch', { headers: { Authorization: `Bearer ${await token()}` }, cache: 'no-store' }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setErr(j?.error || 'לא הצלחנו לטעון'); setList([]); return; }
    setList(j.members || []);
  }
  useEffect(() => { load(); }, []);

  async function markSent(m: M, kind: 'wa' | 'voice' = 'wa') {
    setBusy(m.id);
    const res = await fetch('/api/admin/trial-watch', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id, kind }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { setErr('העדכון לא הצליח - כדאי לנסות שוב'); return; }
    setDone((d) => ({ ...d, [m.id]: true }));
    if (kind === 'voice') setSaved((x) => ({ ...x, [m.id]: 'שלחת לו הקלטה ✓' }));
  }

  // הערה + "לא לטפל עד" (שירן 8.12: "תן לי איפה לשים לך הערות")
  async function saveNote(m: M, snoozeDays: number | null) {
    setBusy(m.id + 'n');
    const note = notes[m.id] ?? m.note ?? '';
    const res = await fetch('/api/admin/trial-watch', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id, action: 'note', note, snoozeDays }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { setErr('השמירה לא הצליחה - כדאי לנסות שוב'); return; }
    setSaved((x) => ({ ...x, [m.id]: snoozeDays ? `נשמר - לא יקפוץ לך ${snoozeDays === 1 ? 'עד מחר' : `${snoozeDays} ימים`}` : 'ההערה נשמרה' }));
    if (snoozeDays) setDone((d) => ({ ...d, [m.id]: true }));
  }

  if (list === null) return null;
  if (!list.length) return err ? <div style={{ color: ceo.danger, fontSize: 14, margin: '0 0 12px' }}>{err}</div> : null;

  const needs = list.filter((m) => m.needsShiran && !done[m.id]);
  const watching = list.filter((m) => !(m.needsShiran && !done[m.id]) && m.level !== 'green');
  const fine = list.filter((m) => !(m.needsShiran && !done[m.id]) && m.level === 'green');
  const dot = (l: M['level']) => <span style={{ width: 10, height: 10, borderRadius: 5, flexShrink: 0, display: 'inline-block', background: l === 'red' ? ceo.danger : l === 'orange' ? ceo.warning : ceo.success }} />;
  const sm = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '7px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  const row = (m: M, i: number, action: boolean) => {
    const txt = edits[m.id] ?? message(m);
    const isOpen = open === m.id;
    return (
      <div key={m.id} style={{ borderTop: i ? `1px solid ${ceo.borderSoft}` : 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0, cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : m.id)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {dot(m.level)}
              <span style={{ fontSize: 15, fontWeight: 800 }}>{m.name}</span>
              <span style={{ fontSize: 12.5, color: m.daysLeft <= 3 ? ceo.danger : ceo.textSecondary, fontWeight: m.daysLeft <= 3 ? 700 : 500 }}>
                {m.daysLeft === 0 ? 'חיוב היום' : `חיוב בעוד ${m.daysLeft} ${m.daysLeft === 1 ? 'יום' : 'ימים'}`} ({he(m.chargeOn)})
              </span>
              {m.isNew && <span style={{ fontSize: 11.5, borderRadius: 999, padding: '1px 8px', background: ceo.accentSoft, color: ceo.accent, fontWeight: 700 }}>חדש</span>}
            </div>
            <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 3 }}>
              {done[m.id] ? (saved[m.id] || 'כתבת לו עכשיו ✓') : m.why}{m.missing.length > 0 && !done[m.id] ? ` · חסר: ${m.missing.join(', ')}` : ''}
            </div>
            {(m.note || notes[m.id]) && <div style={{ fontSize: 12.5, color: ceo.accent, marginTop: 2 }}>הערה שלך: {notes[m.id] ?? m.note}</div>}
          </div>
          {!done[m.id] && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
              {m.isNew && m.welcomePending
                ? <Link href="/admin/new-leads" style={sm(ceo.accent, '#fff')}>להודעת הפתיחה ←</Link>
                : m.voiceDue
                ? <>
                    {/* שירן 9.12: הקלטה קולית - פותחים את הצ'אט שלו בלי טקסט, מקליטים דקה, ומסמנים */}
                    <a href={`https://wa.me/${m.phone}`} target="_blank" rel="noreferrer" onClick={() => setOpened((o) => ({ ...o, [m.id]: true }))} style={sm('#25D366', '#fff')}>🎙 לפתוח צ'אט להקלטה</a>
                    <button disabled={busy === m.id} onClick={() => markSent(m, 'voice')} style={sm(opened[m.id] ? ceo.accent : 'transparent', opened[m.id] ? '#fff' : ceo.textSecondary, opened[m.id] ? undefined : ceo.border)}>✓ הקלטתי</button>
                  </>
                : <>
                    <a href={`https://wa.me/${m.phone}?text=${encodeURIComponent(txt)}`} target="_blank" rel="noreferrer" onClick={() => setOpened((o) => ({ ...o, [m.id]: true }))} style={action ? sm('#25D366', '#fff') : sm('transparent', '#1a9e4f', '#25D366')}>💬 ווטסאפ</a>
                    <button disabled={busy === m.id} onClick={() => markSent(m)} style={sm(opened[m.id] ? ceo.accent : 'transparent', opened[m.id] ? '#fff' : ceo.textSecondary, opened[m.id] ? undefined : ceo.border)}>✓ נשלח</button>
                  </>}
            </div>
          )}
          <button onClick={() => setOpen(isOpen ? null : m.id)} aria-label="פרטים" style={sm('transparent', ceo.textSecondary, ceo.border)}>{isOpen ? '▲' : '⋯'}</button>
        </div>
        {isOpen && (
          <div style={{ padding: '0 14px 12px 14px', fontSize: 13, lineHeight: 1.7 }}>
            <div style={{ background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '8px 10px', marginBottom: 8 }}>
              <div style={{ fontWeight: 700 }}>הערה שלך (נשמרת ומשפיעה על מה שיקפוץ לך):</div>
              <textarea value={notes[m.id] ?? m.note ?? ''} onChange={(e) => setNotes((x) => ({ ...x, [m.id]: e.target.value }))} rows={2} placeholder='למשל: "שלחתי לו ווטסאפ היום", "ביקש שאחזור אליו אחרי החג"'
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.5, background: ceo.surface, border: `1px solid ${ceo.borderSoft}`, borderRadius: 8, padding: '6px 8px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box', marginTop: 4 }} />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                <button disabled={busy === m.id + 'n'} onClick={() => saveNote(m, null)} style={sm('transparent', ceo.textSecondary, ceo.border)}>לשמור הערה</button>
                <span style={{ fontSize: 12.5, color: ceo.textTertiary }}>לא לטפל בו:</span>
                <button disabled={busy === m.id + 'n'} onClick={() => saveNote(m, 1)} style={sm('transparent', ceo.textSecondary, ceo.border)}>עד מחר</button>
                <button disabled={busy === m.id + 'n'} onClick={() => saveNote(m, 3)} style={sm('transparent', ceo.textSecondary, ceo.border)}>3 ימים</button>
                <button disabled={busy === m.id + 'n'} onClick={() => saveNote(m, 7)} style={sm('transparent', ceo.textSecondary, ceo.border)}>שבוע</button>
                {m.snoozeUntil && <button disabled={busy === m.id + 'n'} onClick={() => saveNote(m, 0)} style={sm('transparent', ceo.textSecondary, ceo.border)}>לבטל ({he(m.snoozeUntil)})</button>}
                {saved[m.id] && <span style={{ fontSize: 12.5, color: ceo.success }}>{saved[m.id]} ✓</span>}
              </div>
            </div>
            {m.goals.length > 0 && <div style={{ color: ceo.textSecondary }}>מה חשוב לו (סימן באתר): <b>{m.goals.map((g) => GOAL_LABEL[g] || g).join(' · ')}</b></div>}
            <div style={{ color: ceo.textSecondary }}>מסלול הסוחר שלי: <b>{m.pathPassed >= m.pathTotal ? 'סיים את כל המסלול' : m.pathPassed ? `${m.pathPassed} מתוך ${m.pathTotal} תחנות${m.nextStation ? ` · הבאה: "${m.nextStation}"` : ''}` : 'עוד לא התחיל'}</b></div>
            {m.good.length > 0 && <div style={{ color: ceo.success }}>✓ {m.good.join(' · ')}</div>}
            <div style={{ fontWeight: 700, marginTop: 6 }}>מה כבר קרה איתו:</div>
            {m.events.length === 0 ? <div style={{ color: ceo.textTertiary }}>עוד לא נשלח אליו כלום אישית</div> : m.events.map((e, k) => (
              <div key={k} style={{ color: ceo.textSecondary }}>{he(e.at)} · <b style={{ color: e.who === 'shiran' ? ceo.accent : ceo.textSecondary, fontWeight: 600 }}>{e.who === 'shiran' ? 'את' : 'האתר'}</b> · {e.text}</div>
            ))}
            {!(m.isNew && m.welcomePending) && (
              <>
                <div style={{ fontWeight: 700, marginTop: 8 }}>הנוסח לווטסאפ (אפשר לערוך):</div>
                <textarea value={txt} onChange={(e) => setEdits((x) => ({ ...x, [m.id]: e.target.value }))} rows={Math.min(14, txt.split('\n').length + 1)}
                  style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box', marginTop: 4 }} />
                {false && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <a href={`https://wa.me/${m.phone}?text=${encodeURIComponent(txt)}`} target="_blank" rel="noreferrer" onClick={() => setOpened((o) => ({ ...o, [m.id]: true }))} style={sm('#25D366', '#fff')}>💬 ווטסאפ</a>
                    <button disabled={busy === m.id} onClick={() => markSent(m)} style={sm('transparent', ceo.textSecondary, ceo.border)}>✓ נשלח</button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ background: ceo.surface, border: `1px solid ${needs.length ? ceo.accent : ceo.border}`, borderRadius: 14, marginBottom: 16, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px 8px' }}>
        <div style={{ fontSize: 17, fontWeight: 800 }}>
          החודש הראשון ב-₪1 · {list.length} מנויים
          {needs.length > 0 ? <span style={{ color: ceo.accent }}> · {needs.length} צריכים אותך</span> : <span style={{ color: ceo.success, fontWeight: 600, fontSize: 14 }}> · אף אחד לא מחכה לך עכשיו</span>}
        </div>
        <div style={{ fontSize: 12.5, color: ceo.textTertiary, marginTop: 2 }}>כל מנוי מהיום שהצטרף ועד החיוב הראשון. לחיצה על שם מראה מה כבר נשלח אליו וממי. מי שבסדר - האתר ממשיך איתו לבד.</div>
      </div>
      {err && <div style={{ color: ceo.danger, fontSize: 13, padding: '0 16px 8px' }}>{err}</div>}
      {needs.length > 0 && <div>{needs.map((m, i) => row(m, i, true))}</div>}
      {watching.length > 0 && (
        <details style={{ borderTop: `1px solid ${ceo.borderSoft}` }} open={needs.length === 0}>
          <summary style={{ cursor: 'pointer', padding: '10px 16px', fontSize: 13.5, fontWeight: 700, color: ceo.textSecondary }}>{watching.length} במעקב - חסר להם משהו, האתר מטפל בינתיים</summary>
          {watching.map((m, i) => row(m, i, false))}
        </details>
      )}
      {fine.length > 0 && (
        <details style={{ borderTop: `1px solid ${ceo.borderSoft}` }}>
          <summary style={{ cursor: 'pointer', padding: '10px 16px', fontSize: 13.5, fontWeight: 700, color: ceo.success }}>✓ {fine.length} בסדר: {fine.map((m) => m.firstName || m.name).join(', ')}</summary>
          {fine.map((m, i) => row(m, i, false))}
        </details>
      )}
    </div>
  );
}
