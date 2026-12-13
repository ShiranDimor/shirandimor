'use client';

// הודעות לקבוצת הווטסאפ הישנה "עדכונים" (שירן 13.12.2026): להזמין את מי שנמצא שם לקבוצת הסוחרים "מדברים
// עסקאות" ולאתר (התראות בחינם / חודש ב-₪1). ווטסאפ: שירן שולחת בעצמה - הכפתור רק מעתיק את הטקסט.
// "✓ נשלח" נשמר ב-admin_dismissals (updgroup-<מזהה>), ונוסח ערוך ב-admin_kv (updgroup-text-<מזהה>).
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

const TRADERS_GROUP = 'https://chat.whatsapp.com/KTeIptI2rAY0gyBEGpwVrh';
const SITE = 'shirandimor.com';

type Msg = { id: string; day: string; why: string; text: string };

const MSGS: Msg[] = [
  {
    id: 'u1', day: 'הודעה 1 · שני 14.12', why: 'מעבר: כל הפעילות היום בקבוצת "מדברים עסקאות" - מזמינים להצטרף.',
    text: `היי לכולם 😊

רציתי לעדכן שכל הפעילות שלי עברה לקבוצת *"מדברים עסקאות"*.
שם אני משתפת כשנפתחת עסקה חדשה, מזמינה ללייבים הפתוחים, ועונה על שאלות.

מי שרוצה להמשיך איתי - מצטרפים כאן:
${TRADERS_GROUP}`,
  },
  {
    id: 'u2', day: 'הודעה 2 · רביעי 16.12', why: 'מה יש באתר בחינם - ומבקשים דבר אחד: להפעיל התראות.',
    text: `תזכורת קטנה למי שעוד לא הציץ באתר 👇

בלי מנוי ובלי תשלום יש שם:
*מסלול הסוחר שלי* - תחנות קצרות מהבסיס ועד העסקה הראשונה
*שיעורים פתוחים* מתוך ספריית השיעורים
*התראה לטלפון* בכל פעם שנפתחת אצלי עסקה חדשה

מפעילים התראות בחצי דקה, ומשם הכול נפתח:
${SITE}/alerts?source=upd_group2`,
  },
  {
    id: 'u3', day: 'הודעה 3 · שישי 18.12', why: 'ההצעה: חודש ב-₪1 עד 31.12 - מה מקבלים בפנים.',
    text: `למי שרוצה לראות איך זה נראה מבפנים:

במנוי מקבלים כל עסקה שלי בזמן אמת - *המניה, מחיר הכניסה, הסטופ והיעד* - ישר לטלפון, ועוד לייבים ומעקב אחרי כל עסקה עד שהיא נסגרת.

*עד 31.12 החודש הראשון עולה ₪1*, ואפשר לבטל בהודעה אחת:
${SITE}/subscribe?src=upd_group3`,
  },
  {
    id: 'u4', day: 'הודעה 4 · שלישי 15.12 (יום הלייב)', why: 'הזמנה ללייב הקרוב בקבוצת הסוחרים.',
    text: `השבוע יש לייב פתיחת יום המסחר, ביום שלישי ב-16:30 🎥
עוברים יחד על השוק ועל העסקאות בזמן אמת.

הקישור ללייב נשלח בקבוצת *"מדברים עסקאות"* - מי שעוד לא שם:
${TRADERS_GROUP}`,
  },
];

export default function UpdatesGroupPage() {
  const [sent, setSent] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState('');

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('admin_dismissals').select('item_id, dismissed_at').like('item_id', 'updgroup-%');
      setSent(Object.fromEntries((data || []).map((d: { item_id: string; dismissed_at: string }) => [d.item_id.replace('updgroup-', ''), d.dismissed_at])));
      const { data: kv } = await supabase.from('admin_kv').select('key, value').like('key', 'updgroup-text-%');
      setEdits(Object.fromEntries((kv || []).map((r: { key: string; value: string }) => [r.key.replace('updgroup-text-', ''), r.value])));
    })();
  }, []);

  const txt = (m: Msg) => edits[m.id] ?? m.text;
  function say(t: string) { setFlash(t); setTimeout(() => setFlash(''), 4000); }

  async function saveEdit(m: Msg, value: string) {
    if (value === m.text) { await supabase.from('admin_kv').delete().eq('key', `updgroup-text-${m.id}`); return; }
    await supabase.from('admin_kv').upsert({ key: `updgroup-text-${m.id}`, value, updated_at: new Date().toISOString() });
  }
  async function markSent(id: string) {
    const at = new Date().toISOString();
    setSent((s) => ({ ...s, [id]: at }));
    await supabase.from('admin_dismissals').upsert({ item_id: `updgroup-${id}`, dismissed_at: at });
  }

  const btn = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });

  return (
    <CeoShell title="📣 קבוצת העדכונים הישנה" subtitle="להזמין את מי שנמצא שם לקבוצת הסוחרים ולאתר - התראות בחינם או חודש ב-₪1">
      <div style={{ fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.7, margin: '0 2px 14px' }}>
        4 הודעות לקבוצת העדכונים, אחת בכל פעם. &quot;📋 להעתיק&quot;, מדביקים בקבוצה ושולחים, ואז &quot;✓ נשלח&quot;. אפשר לערוך את הנוסח כאן - הוא נשמר.
      </div>
      {flash && <div style={{ background: ceo.successBg, color: ceo.success, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>{flash}</div>}
      {MSGS.map((m) => (
        <div key={m.id} style={{ background: ceo.surface, border: `1px solid ${sent[m.id] ? ceo.borderSoft : ceo.accent}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{m.day}{sent[m.id] && <span style={{ color: ceo.success, fontSize: 13, marginInlineStart: 8 }}>✓ נשלחה {new Date(sent[m.id]).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>}</div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, margin: '4px 0 10px' }}>{m.why}</div>
          <textarea value={txt(m)} onChange={(e) => setEdits((x) => ({ ...x, [m.id]: e.target.value }))} onBlur={(e) => saveEdit(m, e.target.value)} rows={Math.min(14, txt(m).split('\n').length + 1)}
            style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button onClick={() => { navigator.clipboard?.writeText(txt(m)).catch(() => {}); say('הועתק - מדביקים בקבוצת העדכונים ושולחים'); }} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
            <button onClick={() => markSent(m.id)} style={btn('transparent', ceo.textSecondary, ceo.border)}>{sent[m.id] ? '✓ נשלח' : '✓ נשלח'}</button>
          </div>
        </div>
      ))}
    </CeoShell>
  );
}
