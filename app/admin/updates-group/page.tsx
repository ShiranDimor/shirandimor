'use client';

// הודעות לקבוצת הווטסאפ "עדכונים" (שירן 13.12, עודכן 16.12): להזמין את מי שנמצא שם לערוץ, להתראות באתר
// ולמפגשים הפתוחים. ווטסאפ: שירן שולחת בעצמה - הכפתור רק מעתיק את הטקסט.
// "✓ נשלח" נשמר ב-admin_dismissals (updgroup-<מזהה>), ונוסח ערוך ב-admin_kv (updgroup-text-<מזהה>).
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

const TRADERS_GROUP = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const SITE = 'shirandimor.com';

type Msg = { id: string; date: string; day: string; why: string; text: string };

// שירן 16.12: הקבוצה "מדברים עסקאות" נסגרה - מזמינים לערוץ, להתראות באתר ולמפגשים הפתוחים. בלי הודעות מכירה.
// (u1 שהזמינה לקבוצה ו-u3 של ה-₪1 הוסרו)
const LIVES = `${SITE}/lives`;
const MSGS: Msg[] = [
  {
    id: 'u5', date: '2026-12-16', day: 'הודעה 1 · רביעי 16.12', why: 'מעבר לערוץ: הקבוצה נסגרה, כל העדכונים בערוץ.',
    text: `היי חברים 😊

מעכשיו כל העדכונים שלי עוברים לערוץ החדש - עסקאות, לייבים ומה קורה בשוק.
מצטרפים ולוחצים על הפעמון 🔔 כדי לא לפספס:
${TRADERS_GROUP}

ובשבוע הבא, יום שלישי 22.12 ב-20:00 - מפגש פתוח לכולם בחינם. הפרטים באתר:
${LIVES}`,
  },
  {
    id: 'u8', date: '2026-12-17', day: 'הודעה 2 · חמישי 17.12', why: 'מה יש באתר בחינם - ומבקשים דבר אחד: להשאיר מייל ולקבל את המסלול.',
    text: `תזכורת קטנה למי שעוד לא הציץ באתר 👇

בלי מנוי ובלי תשלום יש שם:
*מסלול הסוחר שלי* - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה
*שיעורים פתוחים* מתוך ספריית השיעורים
*עדכון* בכל פעם שאני נכנסת לעסקה חדשה

משאירים שם ומייל, והמסלול נשלח אליכם:
${SITE}/alerts?source=upd_group2`,
  },
  {
    id: 'u6', date: '2026-12-20', day: 'הודעה 3 · ראשון 20.12', why: 'הזמנה למפגש הפתוח של שלישי 22.12.',
    text: `ביום שלישי, 22.12 ב-20:00, מפגש פתוח לכולם 🎯
"איך אני בוחרת עסקה - מהסורק ועד הכניסה", על גרפים אמיתיים ובזמן אמת.

בחינם, גם בלי מנוי. נכנסים מהאתר ומוסיפים ליומן:
${LIVES}`,
  },
  {
    id: 'u7', date: '2026-12-27', day: 'הודעה 4 · ראשון 27.12', why: 'הזמנה למפגש הפתוח של שלישי 29.12.',
    text: `ביום שלישי, 29.12 ב-20:00, מפגש פתוח אחרון לשנה 🎯
"סיכום 2026 ואיך אני נכנסת ל-2027" - מה עבד לי השנה, מה לא, ואיך אני בונה את התוכנית לשנה הבאה.

בחינם, גם בלי מנוי. נכנסים מהאתר ומוסיפים ליומן:
${LIVES}`,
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

  async function unmark(id: string) {
    setSent((x) => { const n = { ...x }; delete n[id]; return n; });
    await supabase.from('admin_dismissals').delete().eq('item_id', `updgroup-${id}`);
  }

  const btn = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });

  return (
    <CeoShell title="💬 קבוצת העדכונים" subtitle="הודעות מוכנות: הערוץ, מסלול הסוחר ומפגשים פתוחים">
      <div style={{ fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.7, margin: '0 2px 14px' }}>
        הודעה אחת בכל פעם, ביום שלה. &quot;📋 להעתיק&quot; ← מדביקים בקבוצת העדכונים ושולחים ← &quot;✓ שלחתי&quot;. אפשר לערוך את הנוסח כאן.
      </div>
      {flash && <div style={{ background: ceo.successBg, color: ceo.success, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>{flash}</div>}
      {MSGS.map((m) => {
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
        const isSent = !!sent[m.id];
        const nextId = MSGS.find((x) => !sent[x.id] && x.date <= today)?.id;
        const isToday = m.id === nextId;
        const future = !isSent && m.date > today;
        if (isSent) return (
          <div key={m.id} style={{ background: ceo.surface, border: `1px solid ${ceo.borderSoft}`, borderRadius: 14, padding: '12px 18px', marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, color: ceo.textTertiary }}>
            <span><b style={{ color: ceo.success }}>✓ נשלחה</b> · {m.day}</span>
            <button onClick={() => unmark(m.id)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, textDecoration: 'underline' }}>לא נשלחה בעצם</button>
          </div>
        );
        return (
        <div key={m.id} style={{ background: ceo.surface, border: `${isToday ? 2 : 1}px solid ${isToday ? ceo.accent : ceo.borderSoft}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, opacity: future ? 0.6 : 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{isToday && <span style={{ background: ceo.accent, color: '#fff', borderRadius: 999, padding: '2px 10px', fontSize: 13, marginInlineEnd: 8 }}>לשלוח עכשיו</span>}{future && <span style={{ fontSize: 13, color: ceo.textSecondary, marginInlineEnd: 8 }}>עוד לא - </span>}{m.day}</div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, margin: '4px 0 10px' }}>{m.why}</div>
          <textarea value={txt(m)} onChange={(e) => setEdits((x) => ({ ...x, [m.id]: e.target.value }))} onBlur={(e) => saveEdit(m, e.target.value)} rows={Math.min(14, txt(m).split('\n').length + 1)}
            style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
          {!future && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button onClick={() => { navigator.clipboard?.writeText(txt(m)).catch(() => {}); say('הועתק - מדביקים בקבוצת העדכונים ושולחים, ואז "✓ שלחתי"'); }} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
            <button onClick={() => markSent(m.id)} style={btn('transparent', ceo.success, ceo.border)}>✓ שלחתי</button>
          </div>}
        </div>
        );
      })}
    </CeoShell>
  );
}
