'use client';

// "פנייה אישית עד 31.12" - עד 20 אנשים ביום שכבר מכירים את שירן, עם הודעה מוכנה וכפתור ווטסאפ (ר' lib/warmOutreach.ts).
// בלי אימוג'י בהודעות (בווטסאפ אצלה הם יוצאים כ-?), *הדגשה*, וכל קישור בשורה משלו עם שורה ריקה מעליו.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Segment = 'wa' | 'back' | 'updates' | 'invited';
type Person = { id: string; name: string; firstName: string; phone: string; segment: Segment; kind: 'first' | 'last_days'; onPush: boolean; lastContact: string | null; why: string; wasMember?: boolean; cancelledAt?: string | null };

const SITE = 'shirandimor.com';
const CHANNEL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const SEG_LABEL: Record<Segment, string> = {
  wa: 'בקבוצת הווטסאפ, לא מנוי',
  back: 'היה מנוי וביטל',
  updates: 'קבוצת עדכונים',
  invited: 'קיבל הזמנה לקבוצה שוב',
};
const SEG_SRC: Record<Segment, string> = { wa: 'warm_wa', back: 'warm_back', updates: 'warm_upd', invited: 'warm_inv' };

function message(p: Person): string {
  // שירן 7.12: "שירן כאן" לא אישי - פותחים כמו הודעה לחבר, שאלה אמיתית קודם, ההצעה אחר כך
  // שירן 9.12: "אמרנו שאין צורך להציג את עצמי עם מי שדיברנו" - כל מי שבפנייה החמה כבר מכיר אותה (בקבוצת
  // הווטסאפ / קבוצת העדכונים / היה מנוי), אז בלי שורת ההיכרות. היא נשארת רק בהודעה הראשונה לליד חדש.
  const hi = p.firstName ? `היי ${p.firstName}, מה שלומך?` : 'היי, מה שלומך?';
  const src = SEG_SRC[p.segment];
  const alerts = p.onPush ? '' : `\n\nואם רוצים להתחיל בקטן - אפשר לקבל התראות בחינם לנייד על כל עסקה שאני פותחת:\n\n${SITE}/alerts?src=${src}`;
  if (p.kind === 'last_days') {
    return `${hi}\n\nרק רציתי להזכיר - *החודש הראשון ב-₪1 נגמר ב-31.12*.\n\n${SITE}/subscribe?src=warm_last\n\nואם זה לא מתאים עכשיו, הכול טוב לגמרי.`;
  }
  // היה מנוי ועזב לאחרונה (עד 60 יום): לא "עבר זמן" ולא "יש לך מקום בקבוצה" - קודם לשאול מה לא עבד
  const recentLeft = p.cancelledAt && Date.now() - new Date(p.cancelledAt).getTime() < 60 * 24 * 3600 * 1000;
  if (p.wasMember && recentLeft) {
    return `${hi}\n\nרציתי לבדוק מה איתך מאז שעזבת, ואיך הולך עם המסחר.\n\nאם היה משהו שלא עבד בשבילך - באמת אשמח לשמוע, זה עוזר לי לשפר את הקהילה.\n\nואם בא לך לחזור, עד 31.12 *החודש הראשון ב-₪1*:\n\n${SITE}/subscribe?src=warm_back\n\nבכל מקרה, אשמח לשמוע ממך.`;
  }
  if (p.segment === 'back' || p.wasMember) {
    return `${hi}\n\nעבר זמן ורציתי לבדוק מה איתך ואיך הולך עם המסחר.\n\nהרבה השתנה מאז שהיית איתנו: *כל עסקה פתוחה מופיעה בתיק באתר עם כניסה וסטופ*, יש התראות לנייד על כל עסקה ולייבים קבועים.\n\nאם בא לך לחזור, עד 31.12 *החודש הראשון ב-₪1*:\n\n${SITE}/subscribe?src=${src}\n\nויש לי גם ערוץ ווטסאפ חדש לעדכונים מהשוק:\n\n${CHANNEL}\n\nואם משהו לא היה מספיק טוב בפעם הקודמת - באמת אשמח לשמוע.`;
  }
  // שירן 16.12: הקבוצה נסגרה (15.12) - כל מי שהיה בה מוזמן לערוץ. לינק בלבד, שירן שולחת בעצמה.
  if (p.segment === 'wa') {
    return `${hi}\n\nכמו שאולי ראית, ווטסאפ סגרו לנו את הקבוצה. אנחנו ממשיכים בערוץ החדש - מצטרפים ולוחצים על הפעמון כדי לקבל את העדכונים:\n\n${CHANNEL}\n\nואם בא לך לראות את התמונה המלאה - כל עסקה שאני פותחת עם *כניסה, סטופ ולמה*, לייבים וספריית שיעורים - עד 31.12 *החודש הראשון ב-₪1*, ואפשר לבטל מתי שרוצים:\n\n${SITE}/subscribe?src=${src}${alerts}\n\nאשמח לשמוע ממך.`;
  }
  return `${hi}\n\nהשארת אצלי פרטים לפני זמן מה, ורציתי לבדוק מה איתך - איך הולך עם המסחר?\n\nבקהילה אני משתפת כל עסקה שאני פותחת - *כניסה, סטופ ולמה* - יש לייבים וספריית שיעורים. עד 31.12 *החודש הראשון ב-₪1*:\n\n${SITE}/subscribe?src=${src}${alerts}\n\nויש לי גם ערוץ ווטסאפ חדש לעדכונים מהשוק:\n\n${CHANNEL}\n\nאשמח לשמוע ממך.`;
}

export default function WarmOutreach() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [sentToday, setSentToday] = useState(0);
  const [extra, setExtra] = useState(0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [total, setTotal] = useState(0);
  const [skipped, setSkipped] = useState<Record<string, number>>({});
  const [skippedNames, setSkippedNames] = useState<Record<string, string[]>>({});

  async function token() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  }
  async function load() {
    setErr('');
    const res = await fetch('/api/admin/warm-outreach', { headers: { Authorization: `Bearer ${await token()}` }, cache: 'no-store' }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setErr(j?.error || 'לא הצלחנו לטעון את הרשימה'); setPeople([]); return; }
    setPeople(j.people || []); setSentToday(j.sentToday || 0); setOver(Boolean(j.offerOver)); setTotal(j.total || 0); setSkipped(j.skipped || {}); setSkippedNames(j.skippedNames || {});
  }
  useEffect(() => { load(); }, []);

  async function act(p: Person, action: 'sent' | 'replied' | 'remove') {
    setBusy(p.id);
    const res = await fetch('/api/admin/warm-outreach', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: p.id, action, segment: p.segment, name: p.name, kind: p.kind }),
    }).catch(() => null);
    setBusy(null); setConfirmRemove(null);
    if (!res?.ok) { setErr('העדכון לא הצליח - כדאי לנסות שוב'); return; }
    if (action === 'sent') setSentToday((n) => n + 1);
    setPeople((cur) => (cur || []).filter((x) => x.id !== p.id));
  }

  const btn = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  if (over) return null;
  const left = Math.max(0, 20 + extra - sentToday);
  const shown = (people || []).slice(0, left);

  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontSize: 19, fontWeight: 800 }}>🔥 פנייה אישית עד 31.12</div>
        <div style={{ fontSize: 13, color: ceo.textSecondary }}>נשלחו היום: {sentToday} · נשארו ברשימה: {people?.length ?? '…'}</div>
      </div>
      <details style={{ fontSize: 13, color: ceo.textSecondary, lineHeight: 1.7, marginBottom: 6 }}>
        <summary style={{ cursor: 'pointer' }}>איך זה עובד?</summary>
        אנשים שכבר מכירים אותך, מהכי חם: מי שהתחיל לשלם ולא סיים, מי שמקבל התראות, מי שהיה מנוי, מי שבקבוצת הווטסאפ ומי שהגיע לאחרונה. כל אחד מקבל הודעה אישית אחת עם ה-₪1, ומי שעוד לא מקבל התראות - גם קישור להתראות בחינם. מ-27.12 מי שלא ענה מקבל תזכורת אחת על הימים האחרונים.
        20 ביום ("עוד 5" למטה). מי שכתבת לו בשבועיים האחרונים - בסוף הרשימה. &quot;⋯&quot; פותח את ההודעה לעריכה ועוד אפשרויות.
      </details>
      {total > 0 && Object.keys(skipped).length > 0 && (
        <details style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 12 }}>
          <summary style={{ cursor: 'pointer' }}>בארבע הקבוצות יש {total} כרטיסים - {(people?.length || 0)} ברשימה. למה השאר לא מופיעים?</summary>
          {Object.entries(skipped).sort((a, b) => b[1] - a[1]).map(([why, n]) => (
            <div key={why} style={{ marginTop: 6 }}><b>{why}: {n}</b> - {(skippedNames[why] || []).join(', ')}</div>
          ))}
        </details>
      )}
      {err && <div style={{ background: ceo.dangerBg, color: ceo.danger, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>{err} <button onClick={load} style={{ background: 'none', border: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>לנסות שוב</button></div>}
      {people === null ? (
        <div style={{ color: ceo.textTertiary, fontSize: 14 }}>טוען…</div>
      ) : shown.length === 0 ? (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 20, textAlign: 'center', color: ceo.textSecondary }}>
          {people.length === 0 ? 'אין כרגע למי לפנות' : `סיימת את ה-${20 + extra} של היום`}
          {people.length > 0 && <div style={{ marginTop: 10 }}><button onClick={() => setExtra((n) => n + 5)} style={btn(ceo.accent, '#fff')}>עוד 5</button></div>}
        </div>
      ) : (
        <>
          <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, overflow: 'hidden' }}>
          {shown.map((p, i) => {
            const txt = edits[p.id] ?? message(p);
            const wa = `https://wa.me/${p.phone}?text=${encodeURIComponent(txt)}`;
            const isOpen = open === p.id;
            const sm = (bg: string, color: string, border?: string): React.CSSProperties => ({ ...btn(bg, color, border), padding: '7px 12px', fontSize: 13 });
            return (
              <div key={p.id} style={{ borderTop: i ? `1px solid ${ceo.borderSoft}` : 'none', background: opened[p.id] ? ceo.accentSoft : 'transparent' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{p.name}{p.kind === 'last_days' && <span style={{ fontSize: 12, color: ceo.danger, fontWeight: 700, marginInlineStart: 8 }}>תזכורת אחרונה</span>}</div>
                    <div style={{ fontSize: 12.5, color: ceo.textSecondary }}>
                      {p.why ? `🔥 ${p.why}` : SEG_LABEL[p.segment]}
                      {p.lastContact && <span style={{ color: ceo.textTertiary }}> · כתבת לו ב-{new Date(p.lastContact).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <a href={wa} target="_blank" rel="noreferrer" onClick={() => setOpened((m) => ({ ...m, [p.id]: true }))} style={sm('#25D366', '#fff')}>💬 ווטסאפ</a>
                    <button disabled={busy === p.id} onClick={() => act(p, 'sent')} style={sm(opened[p.id] ? ceo.accent : 'transparent', opened[p.id] ? '#fff' : ceo.textSecondary, opened[p.id] ? undefined : ceo.border)}>{busy === p.id ? '…' : '✓ נשלח'}</button>
                    <button onClick={() => setOpen(isOpen ? null : p.id)} aria-label="עוד אפשרויות" style={sm('transparent', ceo.textSecondary, ceo.border)}>{isOpen ? '▲' : '⋯'}</button>
                  </div>
                </div>
                {isOpen && (
                  <div style={{ padding: '0 14px 12px' }}>
                    <textarea value={txt} onChange={(e) => setEdits((m) => ({ ...m, [p.id]: e.target.value }))} rows={Math.min(14, txt.split('\n').length + 1)}
                      style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      <button disabled={busy === p.id} onClick={() => act(p, 'replied')} style={sm('transparent', ceo.success, ceo.success)}>💬 ענה לי</button>
                      {confirmRemove === p.id ? (
                        <>
                          <button onClick={() => act(p, 'remove')} style={sm(ceo.dangerBg, ceo.danger)}>כן, לסמן הסר</button>
                          <button onClick={() => setConfirmRemove(null)} style={sm('transparent', ceo.textTertiary)}>ביטול</button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmRemove(p.id)} style={sm('transparent', ceo.textTertiary)}>🚫 לא לפנות שוב</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          </div>
          {people.length > shown.length && <div style={{ textAlign: 'center', marginTop: 10 }}><button onClick={() => setExtra((n) => n + 5)} style={btn('transparent', ceo.accent, ceo.accent)}>עוד 5</button></div>}
        </>
      )}
    </div>
  );
}
