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
// שירן 16.12: "תמיד תרשום גם מה לרשום בשורה למטה" - הכיתוב לסטטוס (בכיתוב לינק לחיץ, בתמונה לא)
const STATUS_CAPTION = `העדכון המלא כבר בערוץ 👆\nרוצים לדעת כשאני נכנסת לעסקה? 👇\nshirandimor.com/alerts`;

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
  const [followers, setFollowers] = useState('');
  const kvKey = `checklist-${todayIL()}`;

  useEffect(() => {
    (async () => {
      const since = new Date(Date.now() - 20 * 3600e3).toISOString();
      const { data: fk } = await supabase.from('admin_kv').select('value').eq('key', 'channel_followers').maybeSingle();
      setFollowers(fk?.value || '');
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

  async function saveFollowers() {
    const v = followers.replace(/\D/g, '');
    if (!v) return;
    await supabase.from('admin_kv').upsert({ key: 'channel_followers', value: v, updated_at: new Date().toISOString() });
    say('נשמר - מתעדכן ביעד בלוח');
  }

  // סטטוס לערוץ (שירן 16.12): תמונה אנכית מעדכן הבוקר - הכותרת של היום + "העדכון המלא בערוץ"
  async function downloadStatus() {
    if (!digest) return;
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const x = c.getContext('2d'); if (!x) return;
    await document.fonts?.load?.('800 80px Rubik').catch(() => {});
    x.fillStyle = '#121013'; x.fillRect(0, 0, 1080, 1920);
    const img = new Image(); img.src = '/business/shiran.jpg';
    await new Promise((r) => { img.onload = r; img.onerror = r; });
    if (img.naturalWidth) {
      // התמונה שלה ממלאת את החלק העליון (cover), עם מעבר רך לרקע הכהה
      const H = 1080, sc = Math.max(1080 / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * sc, h = img.naturalHeight * sc;
      x.drawImage(img, (1080 - w) / 2, (H - h) / 2.6, w, h);
      const g = x.createLinearGradient(0, 560, 0, 1060); g.addColorStop(0, 'rgba(18,16,19,0)'); g.addColorStop(0.6, 'rgba(18,16,19,0.75)'); g.addColorStop(1, 'rgba(18,16,19,1)');
      x.fillStyle = g; x.fillRect(0, 560, 1080, 530);
    }
    x.direction = 'rtl'; x.textAlign = 'right';
    const day = new Date().toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
    x.font = '700 40px Rubik, Arial, sans-serif';
    const pill = `עדכון הבוקר · ${day}`; const pw = x.measureText(pill).width + 64;
    const pg = x.createLinearGradient(1000 - pw, 0, 1000, 0); pg.addColorStop(0, '#FF6A3D'); pg.addColorStop(1, '#FF2D78');
    x.fillStyle = pg; x.beginPath(); x.roundRect(1000 - pw, 1040, pw, 80, 40); x.fill();
    x.fillStyle = '#fff'; x.fillText(pill, 968, 1094);
    x.fillStyle = '#FFFFFF'; x.font = '800 84px Rubik, Arial, sans-serif';
    const words = digest.title.split(/\s+/); const lines: string[] = []; let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > 920 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.slice(0, 4).forEach((ln, i) => x.fillText(ln, 1000, 1240 + i * 104));
    const yEnd = 1240 + Math.min(4, lines.length) * 104 + 40;
    x.fillStyle = '#B4ADB8'; x.font = '500 46px Rubik, Arial, sans-serif';
    x.fillText('כל הסיכום - בעדכון האחרון בערוץ', 1000, yEnd + 30);
    x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,0.55)'; x.font = '500 36px Rubik, Arial, sans-serif';
    x.fillText('שירן דימור · מדברים עסקאות', 540, 1840);
    const a = document.createElement('a'); a.href = c.toDataURL('image/jpeg', 0.92); a.download = `status-${todayIL()}.jpg`; a.click();
    say('התמונה ירדה - מעלים אותה כסטטוס בערוץ');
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
          <div style={{ fontSize: 17, fontWeight: 800 }}>2. סטטוס בערוץ</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4, lineHeight: 1.7 }}>אחרי שהעדכון עלה: מורידים את התמונה (התמונה שלך + כותרת היום), ובערוץ לוחצים על סמל הסטטוס למעלה ← מעלים את התמונה.</div>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>מה לכתוב בשורה למטה (הכיתוב) - הלינק בכיתוב לחיץ:</div>
          <div style={pre}>{STATUS_CAPTION}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <button onClick={() => copy(STATUS_CAPTION)} style={btn('transparent', ceo.accent, )}>📋 להעתיק את הכיתוב</button>
            <button disabled={!digest} onClick={downloadStatus} style={btn(ceo.accent, '#fff')}>⬇️ להוריד תמונת סטטוס להיום</button>
          </div>
        </div>

        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>3. כשנכנסת לעסקה חדשה</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>רק כשבאמת נפתחה עסקה. בלי המניה - הפרטים למנויים.</div>
          <div style={pre}>{tradeLine}</div>
          <button onClick={() => copy(tradeLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
        </div>

        {liveLine && (
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>4. הלייב הקרוב</div>
            <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>יום-יומיים לפני, ושוב ביום עצמו.</div>
            <div style={pre}>{liveLine}</div>
            <button onClick={() => copy(liveLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
          </div>
        )}

        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>כמה עוקבים יש בערוץ עכשיו?</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>רואים בראש הערוץ בווטסאפ. היעד: 100. מתעדכן בלוח.</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input inputMode="numeric" value={followers} onChange={(e) => setFollowers(e.target.value)} style={{ width: 110, padding: '10px 12px', borderRadius: 10, border: `1px solid ${ceo.border}`, fontFamily: 'inherit', fontSize: 15 }} />
            <button onClick={saveFollowers} style={btn(ceo.accent, '#fff')}>שמירה</button>
          </div>
        </div>
      </div>
      {toast && <div style={{ position: 'fixed', bottom: 24, insetInlineStart: '50%', transform: 'translateX(50%)', background: '#111', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 700, zIndex: 50 }}>{toast}</div>}
    </CeoShell>
  );
}
