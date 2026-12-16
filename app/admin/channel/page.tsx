'use client';

// מה לפרסם היום בערוץ הווטסאפ (שירן 16.12: "אני לוחצת על לפרסם בערוץ והוא לוקח אותי ללוח מודעות").
// כאן הכול מוכן: עדכון הבוקר בנוסח לערוץ + שורות מוכנות (נפתחה עסקה, לייב קרוב).
// ווטסאפ: שירן מפרסמת בעצמה - הכפתורים רק מעתיקים טקסט ופותחים את הערוץ. שום דבר לא נשלח מכאן.
// "✓ פרסמתי" מסמן את שורת הערוץ בצ'קליסט של היום (admin_kv checklist-<תאריך>).
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { CHANNEL_URL } from '@/components/ChannelBar';

const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const ALERTS = 'https://www.shirandimor.com/alerts?src=channel';

// עדכון הבוקר נכתב גם לאתר - בערוץ אין תגובות והקבוצה נסגרה, אז מנקים את מה שלא מתאים
function forChannel(title: string, content: string) {
  const body = content
    .replace(/ לנו בקבוצה/g, ' לנו')
    .replace(/בקבוצה שלנו/g, 'אצלנו')
    .split('\n')
    .filter((l) => !/בתגובות|תגיבו/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return `*${title}*\n\n${body}\n\n🔔 לא לשכוח ללחוץ על הפעמון בערוץ. ומי שעוד לא הפעיל התראות באתר:\n${ALERTS}\n\nמכירים מישהו שזה יכול לעניין? מעבירים לו את הלינק לערוץ 👇\n${CHANNEL_URL}`;
}

type Live = { title: string; scheduled_at: string };

export default function ChannelPage() {
  const [digest, setDigest] = useState<{ title: string; content: string; created_at: string } | null | undefined>(undefined);
  const [live, setLive] = useState<Live | null>(null);
  const [done, setDone] = useState(false);
  const [toast, setToast] = useState('');
  const kvKey = `checklist-${todayIL()}`;

  useEffect(() => {
    (async () => {
      const since = new Date(Date.now() - 20 * 3600e3).toISOString();
      const [{ data: d }, { data: l }, { data: kv }] = await Promise.all([
        supabase.from('announcements').select('title, content, created_at').eq('source_automation_key', 'market-digest').eq('published', true).gte('created_at', since).order('created_at', { ascending: false }).limit(1),
        supabase.from('lives').select('title, scheduled_at').eq('published', true).eq('open_to_all', true).gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(1),
        supabase.from('admin_kv').select('value').eq('key', kvKey).maybeSingle(),
      ]);
      setDigest(d && d[0] ? d[0] : null);
      setLive(l && l[0] ? (l[0] as Live) : null);
      try { setDone((JSON.parse(kv?.value || '[]') as string[]).includes('channel')); } catch { /* */ }
    })();
  }, [kvKey]);

  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2500); };
  const copy = (t: string) => { navigator.clipboard?.writeText(t).then(() => say('הועתק - מדביקים בערוץ ומפרסמים'), () => say('לא הצלחתי להעתיק - אפשר לסמן ולהעתיק ידנית')); };

  async function markDone() {
    const { data: kv } = await supabase.from('admin_kv').select('value').eq('key', kvKey).maybeSingle();
    let list: string[] = [];
    try { list = JSON.parse(kv?.value || '[]'); } catch { /* */ }
    const next = done ? list.filter((k) => k !== 'channel') : Array.from(new Set([...list, 'channel']));
    await supabase.from('admin_kv').upsert({ key: kvKey, value: JSON.stringify(next), updated_at: new Date().toISOString() });
    setDone(!done);
    say(done ? 'הסימון בוטל' : 'סומן בצ׳קליסט ✓');
  }

  const liveLine = live
    ? (() => {
        const dt = new Date(live.scheduled_at);
        const day = dt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'numeric' });
        const hr = dt.toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
        const t = live.title.replace(/\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '');
        return `📺 ${day} ב-${hr}: ${t}\n\nבחינם, גם בלי מנוי. נכנסים מהאתר ומוסיפים ליומן:\nhttps://www.shirandimor.com/lives`;
      })()
    : null;
  const tradeLine = `🔔 נכנסתי עכשיו לעסקה חדשה.\nהמנויים כבר רואים באתר את המניה, הכניסה והסטופ.\n\nרוצים לדעת ברגע שזה קורה? התראה לנייד, בלי עלות:\n${ALERTS}`;

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16, marginBottom: 14 };
  const pre: React.CSSProperties = { whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 14.5, lineHeight: 1.7, background: ceo.borderSoft, borderRadius: 10, padding: 14, margin: '10px 0', maxHeight: 420, overflowY: 'auto' };
  const btn = (bg: string, color: string): React.CSSProperties => ({ background: bg, color, border: 'none', borderRadius: 10, padding: '10px 16px', fontWeight: 700, fontSize: 14.5, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  return (
    <CeoShell title="מה מפרסמים היום בערוץ">
      <div style={{ maxWidth: 760 }}>
        <div style={{ ...card, background: ceo.accentSoft, lineHeight: 1.8, fontSize: 14.5 }}>
          <b>איך מפרסמים (ווטסאפ לא מאפשר להכניס טקסט לערוץ אוטומטית):</b><br />
          1. לוחצים &quot;📋 להעתיק את הנוסח&quot;<br />
          2. פותחים את ווטסאפ (במחשב או בנייד) ← הערוץ &quot;שירן דימור - מדברים עסקאות&quot;<br />
          3. לוחצים בשורה &quot;הקלדת עדכון&quot; ← הדבקה (Ctrl+V) ← שליחה<br />
          4. חוזרים לכאן ולוחצים &quot;✓ פרסמתי&quot;
        </div>

        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>1. עדכון הבוקר</div>
            {done && <span style={{ color: ceo.success, fontWeight: 700, fontSize: 14 }}>✓ פורסם היום</span>}
          </div>
          {digest === undefined && <div style={{ color: ceo.textTertiary, marginTop: 10 }}>טוען…</div>}
          {digest === null && <div style={{ color: ceo.textSecondary, marginTop: 10 }}>עדכון הבוקר של היום עוד לא נכתב (הוא נכתב כל בוקר בסביבות 08:30, ולא בשבת).</div>}
          {digest && (
            <>
              <div style={pre}>{forChannel(digest.title, digest.content)}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => copy(forChannel(digest.title, digest.content))} style={btn(ceo.accent, '#fff')}>📋 להעתיק את הנוסח</button>
                <button onClick={markDone} style={btn('transparent', done ? ceo.textTertiary : ceo.success)}>{done ? 'לבטל סימון' : '✓ פרסמתי'}</button>
              </div>
            </>
          )}
        </div>

        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>2. כשנכנסת לעסקה חדשה</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>רק כשבאמת נפתחה עסקה. בלי המניה - הפרטים למנויים.</div>
          <div style={pre}>{tradeLine}</div>
          <button onClick={() => copy(tradeLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
        </div>

        {liveLine && (
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>3. הלייב הקרוב</div>
            <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>יום-יומיים לפני, ושוב ביום עצמו.</div>
            <div style={pre}>{liveLine}</div>
            <button onClick={() => copy(liveLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
          </div>
        )}
      </div>
      {toast && <div style={{ position: 'fixed', bottom: 24, insetInlineStart: '50%', transform: 'translateX(50%)', background: '#111', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 700, zIndex: 50 }}>{toast}</div>}
    </CeoShell>
  );
}
