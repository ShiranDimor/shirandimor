'use client';

// "מנויים חדשים" (ר' lib/newMembers.ts): צ'קליסט לכל מנוי שהצטרף ב-7 הימים האחרונים -
// לצרף לקבוצת המנויים + הודעת ברוכים הבאים, ויומיים אחרי - תזכורת למי שעוד לא נכנס/לא הפעיל התראות.
// הודעות בלי אימוג'י (בווטסאפ אצלה יוצאים כ-?), בלי "כאן שירן", כל קישור בשורה משלו.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { WA_INTRO } from '@/lib/waIntro';

type M = { id: string; name: string; firstName: string; phone: string; startedAt: string; trial: boolean; loggedIn: boolean; onPush: boolean; stage: 'welcome' | 'nudge'; groupAdded: boolean; groupInvitedAt: string | null; welcomeSentAt: string | null };

const SITE = 'shirandimor.com';

// שירן 8.12: הנוסח צריך להסביר בפשטות מה לעשות (להיכנס לאתר + להפעיל התראות) ולצרף את סרטון ההסבר
// (community-explainer.mp4 - דקה ו-7 שניות, הגרסה שנשלחה לקבוצה, בלי ה-₪1 בסוף). wa.me לא יכול לצרף קובץ,
// לכן כפתור "🎬 סרטון" נפרד: בטלפון משתף ישר לווטסאפ, במחשב מוריד ואז מצרפים עם הסיכה.
const VIDEO = { url: '/push-kit/community-explainer.mp4', name: 'מה-מחכה-באתר.mp4' };

function steps(m: M): string[] {
  const out: string[] = [];
  if (!m.loggedIn) out.push(`*להיכנס לאתר* עם המייל שנרשמת איתו. שם כל העסקאות הפתוחות, הלייבים וספריית השיעורים:\n\n${SITE}/login`);
  if (!m.onPush) out.push(`*להפעיל התראות*, ככה כל עסקה שאני פותחת מגיעה ישר לנייד, בזמן אמת:\n\n${SITE}/alerts`);
  return out;
}

function message(m: M): string {
  // שורת ההיכרות רק בהודעת הפתיחה - בתזכורת הוא כבר קיבל ממנה הודעה (שירן 8.12)
  const hi = (m.firstName ? `היי ${m.firstName}, מה שלומך?` : 'היי, מה שלומך?') + (m.stage === 'nudge' ? '' : '\n' + WA_INTRO);
  const st = steps(m);
  const list = st.map((x, i) => (st.length > 1 ? `${i + 1}. ` : '') + x).join('\n\n');
  const video = 'צירפתי סרטון קצר (דקה) שמראה מה מחכה לך באתר.';
  if (m.stage === 'nudge') {
    const missing = !m.loggedIn && !m.onPush ? 'יצא לך להיכנס לאתר ולהפעיל התראות' : !m.loggedIn ? 'יצא לך להיכנס לאתר' : 'הפעלת התראות';
    return `${hi}\nראיתי שעוד לא ${missing}, וחבל - ככה העסקאות והעדכונים לא מגיעים אליך בזמן אמת.\n\nזה לוקח דקה:\n\n${list}\n\n${video}\n\n*נתקעת במשהו?* פשוט לכתוב לי כאן ואעזור.`;
  }
  if (st.length === 0) return `${hi}\nשמחה שהצטרפת לקהילה!\n\nראיתי שכבר נכנסת והפעלת התראות - מעולה. כל עסקה שאני פותחת תגיע ישר לנייד, והלייבים והשיעורים מחכים באתר.\n\n${video}\n\nואם משהו לא ברור, פשוט לכתוב לי כאן.`;
  return `${hi}\nשמחה שהצטרפת לקהילה!\n\nכדי להתחיל נכון, ${st.length === 1 ? 'צעד אחד קטן' : 'שני צעדים קטנים'}:\n\n${list}\n\n${video}\n\nואם משהו לא עובד, פשוט לכתוב לי כאן ואעזור.`;
}

export default function NewMembers() {
  const [list, setList] = useState<M[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  useEffect(() => { fetch(VIDEO.url).then((r) => r.blob()).then((b) => setVideoFile(new File([b], VIDEO.name, { type: b.type || 'video/mp4' }))).catch(() => {}); }, []);
  function say(t: string) { setFlash(t); setTimeout(() => setFlash(''), 6000); }
  // בטלפון: סרטון + טקסט יחד ישר לווטסאפ (בוחרים את השיחה). במחשב: מוריד את הסרטון ומעתיק את הטקסט.
  function shareVideo(text: string) {
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (videoFile && nav.share && nav.canShare?.({ files: [videoFile] })) {
      nav.share({ files: [videoFile], text }).catch(() => {});
      return;
    }
    const a = document.createElement('a'); a.href = VIDEO.url; a.download = VIDEO.name; a.click();
    say('הסרטון ירד למחשב. עכשיו "💬 ווטסאפ" פותח את השיחה עם הטקסט - שולחים, ואז מצרפים את הסרטון עם הסיכה 📎.');
  }

  async function token() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  }
  async function load() {
    const res = await fetch('/api/admin/new-members', { headers: { Authorization: `Bearer ${await token()}` }, cache: 'no-store' }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setErr(j?.error || 'לא הצלחנו לטעון'); setList([]); return; }
    setList(j.members || []);
  }
  useEffect(() => { load(); }, []);

  async function act(m: M, action: 'welcome' | 'group' | 'invited' | 'nudge') {
    setBusy(m.id + action);
    const res = await fetch('/api/admin/new-members', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: m.id, action }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { setErr('העדכון לא הצליח - כדאי לנסות שוב'); return; }
    setList((cur) => (cur || []).flatMap((x) => {
      if (x.id !== m.id) return [x];
      if (action === 'invited') return [{ ...x, groupInvitedAt: new Date().toISOString() }];
      if (action === 'group') return x.welcomeSentAt || opened[x.id + 'sent'] ? [] : [{ ...x, groupAdded: true }];
      if (action === 'welcome') { setOpened((o) => ({ ...o, [x.id + 'sent']: true })); return x.groupAdded ? [] : [x]; }
      return [];
    }));
  }

  if (!list || list.length === 0) return err ? <div style={{ color: ceo.danger, fontSize: 14, margin: '12px 0' }}>{err}</div> : null;

  const sm = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '7px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });
  const chip = (ok: boolean, label: string) => (
    <span style={{ fontSize: 12, borderRadius: 999, padding: '2px 9px', background: ok ? ceo.successBg : ceo.dangerBg, color: ok ? ceo.success : ceo.danger }}>{ok ? '✓' : '✗'} {label}</span>
  );

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 4 }}>🎉 מנויים חדשים ({list.length})</div>
      <div style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 10, lineHeight: 1.6 }}>
        לכל מנוי חדש: לצרף לקבוצת הווטסאפ של המנויים ולשלוח את הודעת הפתיחה. ההודעה מכוונת בדיוק למה שעוד חסר לו (כניסה לאתר / התראות). מי שחסם צירוף ישיר - "שלחתי הזמנה בקישור", והוא נשאר כאן עד שמסמנים שהצטרף. יומיים אחרי, מי שעדיין לא נכנס או לא הפעיל התראות חוזר לכאן עם תזכורת קצרה.
      </div>
      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, overflow: 'hidden' }}>
        {list.map((m, i) => {
          const txt = edits[m.id + m.stage] ?? message(m);
          const wa = `https://wa.me/${m.phone}?text=${encodeURIComponent(txt)}`;
          const isOpen = open === m.id;
          const sentNow = opened[m.id + 'sent'] || (m.stage === 'welcome' && !!m.welcomeSentAt);
          return (
            <div key={m.id} style={{ borderTop: i ? `1px solid ${ceo.borderSoft}` : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>
                    {m.name} <span style={{ fontSize: 12, fontWeight: 600, color: ceo.textSecondary }}>{m.trial ? '₪1' : '₪400'} · הצטרף {new Date(m.startedAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>
                    {m.stage === 'nudge' && <span style={{ fontSize: 12, color: ceo.danger, fontWeight: 700, marginInlineStart: 8 }}>תזכורת</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{chip(m.loggedIn, 'נכנס לאתר')}{chip(m.onPush, 'התראות')}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
                  {m.stage === 'welcome' && !m.groupAdded && (m.groupInvitedAt ? (
                    <>
                      <span style={{ fontSize: 12.5, color: ceo.textSecondary, alignSelf: 'center' }}>⏳ קיבל הזמנה לקבוצה ב-{new Date(m.groupInvitedAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>
                      <button disabled={busy === m.id + 'group'} onClick={() => act(m, 'group')} style={sm('transparent', ceo.textSecondary, ceo.border)}>✓ הצטרף לקבוצה</button>
                    </>
                  ) : (
                    <>
                      <button disabled={busy === m.id + 'group'} onClick={() => act(m, 'group')} style={sm('transparent', ceo.textSecondary, ceo.border)}>צירפתי לקבוצה</button>
                      <button disabled={busy === m.id + 'invited'} onClick={() => act(m, 'invited')} title="כשאי אפשר לצרף ישירות (חסם בהגדרות) ושלחת לו קישור הזמנה" style={sm('transparent', ceo.textSecondary, ceo.border)}>שלחתי הזמנה בקישור</button>
                    </>
                  ))}
                  {m.stage === 'welcome' && m.groupAdded && <span style={{ ...sm(ceo.successBg, ceo.success), cursor: 'default' }}>✓ בקבוצת המנויים</span>}
                  {!sentNow && (
                    <>
                      <a href={wa} target="_blank" rel="noreferrer" onClick={() => setOpened((o) => ({ ...o, [m.id]: true }))} style={sm('#25D366', '#fff')}>💬 ווטסאפ</a>
                      <button onClick={() => { shareVideo(txt); setOpened((o) => ({ ...o, [m.id]: true })); }} title="בטלפון: נשלח יחד עם הטקסט. במחשב: יורד, ומצרפים בשיחה עם הסיכה" style={sm('transparent', ceo.textSecondary, ceo.border)}>🎬 עם הסרטון</button>
                      <button disabled={busy === m.id + m.stage} onClick={() => act(m, m.stage)} style={sm(opened[m.id] ? ceo.accent : 'transparent', opened[m.id] ? '#fff' : ceo.textSecondary, opened[m.id] ? undefined : ceo.border)}>✓ נשלח</button>
                      <button onClick={() => setOpen(isOpen ? null : m.id)} aria-label="ההודעה" style={sm('transparent', ceo.textSecondary, ceo.border)}>{isOpen ? '▲' : '⋯'}</button>
                    </>
                  )}
                </div>
              </div>
              {isOpen && !sentNow && (
                <div style={{ padding: '0 14px 12px' }}>
                  <textarea value={txt} onChange={(e) => setEdits((x) => ({ ...x, [m.id + m.stage]: e.target.value }))} rows={Math.min(16, txt.split('\n').length + 1)}
                    style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {flash && <div style={{ position: 'fixed', bottom: 70, left: '50%', transform: 'translateX(-50%)', background: '#1f1f1f', color: '#fff', padding: '10px 16px', borderRadius: 10, fontSize: 14, zIndex: 70, maxWidth: 520 }}>{flash}</div>}
    </div>
  );
}
