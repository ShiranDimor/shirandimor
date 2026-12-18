'use client';

// מה לפרסם היום בערוץ הווטסאפ (שירן 16.12: "אני לוחצת על לפרסם בערוץ והוא לוקח אותי ללוח מודעות").
// כאן הכול מוכן: עדכון הבוקר בנוסח לערוץ + שורות מוכנות (נפתחה עסקה, לייב קרוב).
// ווטסאפ: שירן מפרסמת בעצמה - הכפתורים רק מעתיקים טקסט ופותחים את הערוץ. שום דבר לא נשלח מכאן.
// "✓ פרסמתי" מסמן את שורת הערוץ בצ'קליסט של היום (admin_kv checklist-<תאריך>).
import { useEffect, useState } from 'react';
import { seriesOfDay, WELCOME_POST } from '@/lib/channelSeries';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { CHANNEL_URL } from '@/components/ChannelBar';

const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const ALERTS = 'https://www.shirandimor.com/alerts?src=channel';
// שירן 16.12: "תמיד תרשום גם מה לרשום בשורה למטה" - הכיתוב לסטטוס (בכיתוב לינק לחיץ, בתמונה לא)
const BELL_LINE = '🔔 כדי שהפוסטים מהערוץ יגיעו אליכם: נכנסים לערוץ ולוחצים על הפעמון למעלה. בלי זה הערוץ אצלכם על שקט.';
// 16.12 (שירן): להפריד בבירור בין הפעמון בערוץ לבין ההתראה באתר, ולא להטעות - ההתראה החינמית רק אומרת שנפתחה עסקה
const SITE_ALERT = `📲 ובנפרד מהערוץ - התראה לנייד מהאתר, ברגע שאני נכנסת לעסקה חדשה.\nההתראה אומרת שנפתחה עסקה. שם המניה והפרטים המלאים - למנויים.\nההפעלה בחינם:\n${ALERTS}`;
// 16.12 (שירן): בערוץ ההתראות כבויות כברירת מחדל - בכל סטורי ובכל פרסום מזכירים להדליק את הפעמון
const STATUS_CAPTION = `סיכום הבוקר המלא בפוסט האחרון בערוץ\nהתראה לנייד ברגע שאני נכנסת לעסקה, בחינם: shirandimor.com/alerts`;

// 17.12 (שירן: "אני מעתיקה מהלפטופ ולא מצליחה לרדת שורה"): בכיתוב של סטטוס בווטסאפ במחשב ירידות השורה נעלמות
// בהדבקה. לכן כיתוב הסטורי בשורה אחת זורמת - כל חלק נגמר בנקודה, הלינק מוקף ברווחים, וזה נקרא טוב גם בלי ירידות שורה
function flat(t: string) {
  return t.split(/\n+/).map((l) => l.trim()).filter(Boolean)
    .map((l) => (/[.!?:…]$|https?:\/\/\S+$|\.com\/\S*$|[\u{1F300}-\u{1FAFF}\u2600-\u27BF]$/u.test(l) ? l : l + '.'))
    .join(' ').replace(/\s{2,}/g, ' ');
}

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
  return `*${title}*\n\n${body}\n\n${BELL_LINE}\n\n${SITE_ALERT}\n\nמכירים מישהו שזה יכול לעניין? מעבירים לו את הלינק לערוץ 👇\n${CHANNEL_URL}`;
}

type Live = { title: string; scheduled_at: string };

export default function ChannelPage() {
  const [digest, setDigest] = useState<{ title: string; content: string; created_at: string } | null | undefined>(undefined);
  const [live, setLive] = useState<Live | null>(null);
  const [done, setDone] = useState(false);
  const [toast, setToast] = useState('');
  const [followers, setFollowers] = useState('');
  const [posted, setPosted] = useState<string[]>([]); // סטוריז שכבר עלו היום (admin_kv channel-stories-<תאריך>)
  const [lastClosed, setLastClosed] = useState<{ symbol: string; pct: number } | null>(null);
  const kvKey = `checklist-${todayIL()}`;
  type OpenT = { id: string; symbol: string; direction: string; entry_price: number; current_price: number | null; opened_at: string };
  const [openTrades, setOpenTrades] = useState<OpenT[]>([]);
  const [pickT, setPickT] = useState('');
  const [themeShift, setThemeShift] = useState<Record<string, number>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [hideSym, setHideSym] = useState(false);
  // 17.12 (שירן: "אני רוצה לכתוב על מניה שנסגרה היום"): עסקאות שנסגרו ב-7 הימים האחרונים - פוסט אישי מוכן
  type ClosedT = { id: string; symbol: string; direction: string; entry_price: number; exit_price: number; target_price: number | null; stop_loss: number | null; opened_at: string; closed_at: string };
  const [closedTrades, setClosedTrades] = useState<ClosedT[]>([]);
  const [pickC, setPickC] = useState('');

  useEffect(() => {
    (async () => {
      const since = new Date(Date.now() - 20 * 3600e3).toISOString();
      const { data: fk } = await supabase.from('admin_kv').select('value').eq('key', 'channel_followers').maybeSingle();
      setFollowers(fk?.value || '');
      const { data: sk } = await supabase.from('admin_kv').select('value').eq('key', `channel-stories-${todayIL()}`).maybeSingle();
      try { setPosted(JSON.parse(sk?.value || '[]')); } catch { /* */ }
      const [{ data: d }, { data: l }, { data: kv }] = await Promise.all([
        supabase.from('announcements').select('title, content, created_at').eq('source_automation_key', 'market-digest').eq('published', true).gte('created_at', since).order('created_at', { ascending: false }).limit(1),
        supabase.from('lives').select('title, scheduled_at').eq('published', true).eq('open_to_all', true).gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(1),
        supabase.from('admin_kv').select('value').eq('key', kvKey).maybeSingle(),
      ]);
      setDigest(d && d[0] ? d[0] : null);
      const { data: tc } = await supabase.from('trades').select('symbol, direction, entry_price, exit_price, closed_at').eq('status', 'closed').not('exit_price', 'is', null).is('parent_trade_id', null).gte('closed_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('closed_at', { ascending: false }).limit(1);
      if (tc && tc[0]) { const t = tc[0] as { symbol: string; direction: string; entry_price: number; exit_price: number }; setLastClosed({ symbol: t.symbol, pct: ((t.exit_price - t.entry_price) / t.entry_price) * 100 * (t.direction === 'short' ? -1 : 1) }); }
      setLive(l && l[0] ? (l[0] as Live) : null);
      const { data: cts } = await supabase.from('trades').select('id, symbol, direction, entry_price, exit_price, target_price, stop_loss, opened_at, closed_at').eq('status', 'closed').not('exit_price', 'is', null).is('parent_trade_id', null).gte('closed_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('closed_at', { ascending: false });
      const cl = (cts || []) as ClosedT[];
      setClosedTrades(cl);
      setPickC(cl[0]?.id || '');
      const { data: ot } = await supabase.from('trades').select('id, symbol, direction, entry_price, current_price, opened_at').eq('status', 'open').is('parent_trade_id', null).order('opened_at', { ascending: false });
      const ots = (ot || []) as OpenT[];
      setOpenTrades(ots);
      const want = (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('trade') : '') || '';
      setPickT((ots.find((t) => t.symbol.toUpperCase() === want.toUpperCase()) || ots[0])?.id || '');
      try { setDone((JSON.parse(kv?.value || '[]') as string[]).includes('channel')); } catch { /* */ }
    })();
  }, [kvKey]);

  async function togglePosted(key: string) {
    const next = posted.includes(key) ? posted.filter((k) => k !== key) : [...posted, key];
    setPosted(next);
    await supabase.from('admin_kv').upsert({ key: `channel-stories-${todayIL()}`, value: JSON.stringify(next), updated_at: new Date().toISOString() });
  }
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
  // 16.12 (שירן: "3-4 סטוריז ביום, לפחות בהתחלה"): ארבע תמונות אנכיות מוכנות לסטטוס של הערוץ - כל אחת עם כיתוב.
  // התמונה שלה מהטיילת למעלה, תווית + כותרת גדולה + שורת משנה. ווטסאפ: היא מעלה בעצמה, כאן רק מורידים קובץ
  const series = seriesOfDay();
  const isSunday = new Date().getDay() === 0;
  type Story = { key: string; label: string; title: string; sub: string; caption: string };
  const liveWhen = live ? new Date(live.scheduled_at).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'numeric' }) + ' ב-' + new Date(live.scheduled_at).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }) : '';
  // 18.12 (תוכנית 30 יום): תמונה אחת ביום - מפגש פתוח קרוב, אחרת עסקה מהשבוע, אחרת עדכון הבוקר
  const pickKeyOf = (list: Story[]) => (list.find((x) => x.key === 'live') || list.find((x) => x.key === 'trade') || list[0])?.key;
  const stories: Story[] = [
    ...(digest ? [{ key: 'digest', label: `עדכון הבוקר · ${new Date().toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' })}`, title: digest.title, sub: 'כל הסיכום - בעדכון האחרון בערוץ', caption: STATUS_CAPTION }] : []),
    ...(lastClosed ? [{ key: 'trade', label: 'מהתיק שלי השבוע', title: `${lastClosed.symbol} נסגרה ${lastClosed.pct >= 0 ? 'ברווח' : 'בהפסד'} של ${Math.abs(lastClosed.pct).toFixed(1)}%`, sub: lastClosed.pct >= 0 ? 'כל העסקאות - גם ההפסדים - באתר' : 'הסטופ עשה את העבודה. כל העסקאות באתר', caption: `כל העסקאות שלי, גם ההפסדים 👇\nshirandimor.com/portfolio\n\nזו לא המלצה להשקעה` }] : []),
    ...(live ? [{ key: 'live', label: 'מפגש פתוח לכולם', title: live.title.replace(/^מפגש פתוח לכולם\s*-\s*/, '').replace(/\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, ''), sub: `${liveWhen} · בחינם`, caption: `מפגש פתוח לכולם, בחינם 🎯\nנרשמים ומוסיפים ליומן 👇\nshirandimor.com/lives` }] : []),
    // 16.12: תמיד גם סטורי אחד שמוביל לאתר (מסלול הסוחר בחינם) - כדי שיהיו 3-4 ביום ושכל יום יהיה צעד אחד לאתר
    { key: 'path', label: 'בחינם באתר', title: 'מסלול הסוחר שלי: 10 תחנות קצרות, מאפס ועד העסקה הראשונה', sub: 'שם, מייל ונייד - והמסלול אצלכם', caption: `מסלול הסוחר שלי, בחינם 🎁\nשם, מייל ונייד - והמסלול נשלח אליכם 👇\nshirandimor.com/path` },
    // 16.12 (שירן: "מה שמעניין זה איך מתחילים, לא עסקה של 10,000 ₪"): פריט היום מסדרת "איך מתחילים"
    { key: 'series', label: series.theme, title: series.title, sub: series.sub, caption: `${series.title} 👇\n${series.link}` },
    // סטורי נפרד שכולו "להדליק את הפעמון" - בימים א', ג', ה' (כדי שכל מי שהצטרף לאחרונה יראה)
    ...([0, 2, 4].includes(new Date().getDay()) ? [{ key: 'bell', label: 'רגע לפני שממשיכים', title: 'בערוץ ההתראות כבויות. לחיצה על הפעמון למעלה - וכל עדכון מגיע', sub: 'לוקח שנייה', caption: `🔔 לוחצים על הפעמון בראש הערוץ\nככה לא מפספסים עסקה, לייב או עדכון` }] : []),
  ].map((st) => (st.key === 'bell' || st.caption.includes('הפעמון') ? st : { ...st, caption: `${st.caption}\n\n${BELL_LINE}` }));
  const pickKey = pickKeyOf(stories);

  // 17.12 (שירן: "כל הזמן התמונה לסטורי היא עם הרקע שלי, לא חייב תמיד אותו הדבר" + "לא לשכוח להזכיר להפעיל את
  // ההתראות בערוץ"): 5 עיצובים מתחלפים (לפי היום והסטורי, ואפשר "עיצוב אחר"), ובכל תמונה שורת פעמון בתחתית.
  const dayN = Math.floor(Date.now() / 864e5);
  const THEMES = 5;
  async function renderStory(st: Story, theme: number): Promise<string> {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const x = c.getContext('2d'); if (!x) return '';
    await document.fonts?.load?.('800 80px Rubik').catch(() => {});
    let rnd = (st.key.length * 7919 + dayN) % 2147483647;
    const r = () => (rnd = (rnd * 48271) % 2147483647) / 2147483647;
    let ink = '#FFFFFF', sub = '#B4ADB8', textTop = 1240;
    if (theme === 0) {
      x.fillStyle = '#121013'; x.fillRect(0, 0, 1080, 1920);
      const img = new Image(); img.src = '/business/shiran.jpg';
      await new Promise((res) => { img.onload = res; img.onerror = res; });
      if (img.naturalWidth) {
        const H = 1080, sc = Math.max(1080 / img.naturalWidth, H / img.naturalHeight);
        const w = img.naturalWidth * sc, h = img.naturalHeight * sc;
        x.drawImage(img, (1080 - w) / 2, (H - h) / 2.6, w, h);
        const g = x.createLinearGradient(0, 560, 0, 1060); g.addColorStop(0, 'rgba(18,16,19,0)'); g.addColorStop(0.6, 'rgba(18,16,19,0.75)'); g.addColorStop(1, 'rgba(18,16,19,1)');
        x.fillStyle = g; x.fillRect(0, 560, 1080, 530);
      }
    } else if (theme === 1) {
      // זוהר רך: כתמי צבע מטושטשים על כהה
      x.fillStyle = '#0E0C14'; x.fillRect(0, 0, 1080, 1920);
      x.filter = 'blur(120px)';
      for (const [cx, cy, rad, col] of [[200, 380, 420, '#FF2D78'], [880, 620, 380, '#7B3FF2'], [560, 160, 300, '#FF8A3D']] as [number, number, number, string][]) {
        x.fillStyle = col; x.globalAlpha = 0.75; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
      }
      x.filter = 'none'; x.globalAlpha = 1; textTop = 880;
    } else if (theme === 2) {
      // גרף נרות מופשט (לא מניה אמיתית) ברקע
      x.fillStyle = '#0B1220'; x.fillRect(0, 0, 1080, 1920);
      let p = 760;
      for (let i = 0; i < 22; i++) {
        const o = p, c2 = Math.max(200, Math.min(900, p + (r() - 0.58) * 120)), hi = Math.min(o, c2) - r() * 60, lo = Math.max(o, c2) + r() * 60;
        const cx = 70 + i * 45; x.globalAlpha = 0.5;
        x.strokeStyle = x.fillStyle = c2 < o ? '#22C55E' : '#EF4444';
        x.fillRect(cx - 2, hi, 4, lo - hi); x.fillRect(cx - 14, Math.min(o, c2), 28, Math.max(5, Math.abs(c2 - o))); p = c2;
      }
      x.globalAlpha = 1;
      const g = x.createLinearGradient(0, 300, 0, 1200); g.addColorStop(0, 'rgba(11,18,32,0)'); g.addColorStop(1, 'rgba(11,18,32,1)');
      x.fillStyle = g; x.fillRect(0, 300, 1080, 900); sub = '#94A3B8'; textTop = 1180;
    } else if (theme === 3) {
      // בהיר: לבן עם צורה ורודה גדולה
      x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, 1080, 1920);
      const g = x.createLinearGradient(0, 0, 1080, 900); g.addColorStop(0, '#FF2D78'); g.addColorStop(1, '#FF8A3D');
      x.fillStyle = g; x.beginPath(); x.ellipse(900, 260, 620, 520, -0.4, 0, Math.PI * 2); x.fill();
      ink = '#151821'; sub = '#4B5160'; textTop = 1020;
    } else {
      // צבע מלא: גרדיאנט ורוד-כתום
      const g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, '#FF2D78'); g.addColorStop(1, '#FF8A3D');
      x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
      x.fillStyle = 'rgba(255,255,255,0.10)'; x.beginPath(); x.arc(120, 300, 360, 0, Math.PI * 2); x.fill();
      sub = 'rgba(255,255,255,0.85)'; textTop = 820;
    }
    x.direction = 'rtl'; x.textAlign = 'right';
    x.font = '700 40px Rubik, Arial, sans-serif';
    const pw = x.measureText(st.label).width + 64;
    if (theme === 4) { x.fillStyle = 'rgba(255,255,255,0.22)'; } else { const pg = x.createLinearGradient(1000 - pw, 0, 1000, 0); pg.addColorStop(0, '#FF6A3D'); pg.addColorStop(1, '#FF2D78'); x.fillStyle = pg; }
    x.beginPath(); x.roundRect(1000 - pw, textTop - 200, pw, 80, 40); x.fill();
    x.fillStyle = '#fff'; x.fillText(st.label, 968, textTop - 146);
    x.fillStyle = ink; x.font = '800 84px Rubik, Arial, sans-serif';
    const words = st.title.split(/\s+/); const lines: string[] = []; let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > 920 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.slice(0, 4).forEach((ln, i) => x.fillText(ln, 1000, textTop + i * 104));
    const yEnd = textTop + Math.min(4, lines.length) * 104 + 40;
    x.fillStyle = sub; x.font = '500 46px Rubik, Arial, sans-serif';
    x.fillText(st.sub, 1000, yEnd + 30);
    // שורת הפעמון - בכל סטורי (בערוץ ההתראות כבויות כברירת מחדל)
    x.textAlign = 'center';
    x.fillStyle = theme === 3 ? 'rgba(21,24,33,0.07)' : 'rgba(255,255,255,0.14)';
    x.beginPath(); x.roundRect(90, 1660, 900, 104, 52); x.fill();
    x.fillStyle = ink; x.font = '700 36px Rubik, Arial, sans-serif';
    x.fillText('🔔 בערוץ: לוחצים על הפעמון - אחרת הוא על שקט', 540, 1725);
    x.fillStyle = theme === 3 ? 'rgba(21,24,33,0.45)' : 'rgba(255,255,255,0.55)'; x.font = '500 34px Rubik, Arial, sans-serif';
    x.fillText('שירן דימור · מדברים עסקאות', 540, 1850);
    return c.toDataURL('image/jpeg', 0.92);
  }
  const themeOf = (st: Story, k: number) => ((st.key === 'bell' ? 4 : (k + dayN)) + (themeShift[st.key] || 0)) % THEMES;
  async function drawStory(st: Story, k: number) {
    const url = await renderStory(st, themeOf(st, k));
    const a = document.createElement('a'); a.href = url; a.download = `story-${st.key}-${todayIL()}.jpg`; a.click();
    say('התמונה ירדה');
  }
  useEffect(() => {
    let off = false;
    (async () => {
      const out: Record<string, string> = {};
      for (const [k, st] of stories.entries()) out[st.key + ':' + themeOf(st, k)] = await renderStory(st, themeOf(st, k));
      if (!off) setPreviews((p) => ({ ...p, ...out }));
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stories.map((x) => x.key + x.title).join('|'), JSON.stringify(themeShift)]);

  const liveLine = live
    ? (() => {
        const dt = new Date(live.scheduled_at);
        const day = dt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'numeric' });
        const hr = dt.toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
        const t = live.title.replace(/\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '');
        return `📺 ${day} ב-${hr}: ${t}\n\nבחינם, גם בלי מנוי. נכנסים מהאתר ומוסיפים ליומן:\nhttps://www.shirandimor.com/lives\n\n${BELL_LINE}`;
      })()
    : null;
  const tradeLine = `📍 נכנסתי עכשיו לעסקה חדשה.\nהמנויים כבר רואים באתר את המניה, הכניסה והסטופ.\n\n${SITE_ALERT}\n\n${BELL_LINE}`;

  const openUpdate = (() => {
    const t = openTrades.find((x) => x.id === pickT);
    if (!t) return null;
    const entry = Number(t.entry_price), cur = Number(t.current_price);
    const pct = cur ? ((cur - entry) / entry) * 100 * (t.direction === 'short' ? -1 : 1) : null;
    const d = new Date(t.opened_at);
    const since = `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
    const name = hideSym ? 'עסקה פתוחה בתיק' : `${t.symbol} - עסקה פתוחה בתיק`;
    const pctTxt = pct === null ? '' : `${pct >= 0 ? '+' : '-'}${Math.abs(pct).toFixed(1)}%`;
    const body = pct === null || pct >= 0
      ? `מה אני עושה עכשיו? כלום.\nהסטופ והיעד במקומם, ואני לא נוגעת.\n\nבסווינג החלק הקשה הוא לא הכניסה - זה לשבת בשקט כשהעסקה עובדת, ולא לסגור מוקדם מפחד שהרווח ייעלם.`
      : `מה אני עושה עכשיו? כלום.\nהסטופ במקומו - הוא קבע מראש כמה אני מוכנה להפסיד, ואני לא מזיזה אותו.\n\nבסווינג עסקה יכולה לרדת לפני שהיא עולה. התוכנית נקבעה לפני הכניסה, לא תוך כדי.`;
    return `📊 עדכון: ${name}\nנכנסתי ב-${since}${pctTxt ? `. כרגע ${pctTxt}` : ''}\n\n${body}\n\nהמנויים רואים באתר את הכניסה, הסטופ והיעד, ומקבלים עדכון כשמשהו משתנה.\n\n${SITE_ALERT}\n\nזו לא המלצה להשקעה\n\n${BELL_LINE}`;
  })();

  const closedPost = (() => {
    const t = closedTrades.find((x) => x.id === pickC);
    if (!t) return null;
    const entry = Number(t.entry_price), exit = Number(t.exit_price);
    const pct = ((exit - entry) / entry) * 100 * (t.direction === 'short' ? -1 : 1);
    const pctTxt = `\u200f${pct >= 0 ? '+' : '-'}${Math.abs(pct).toFixed(1)}%`;
    const o = new Date(t.opened_at), c = new Date(t.closed_at);
    const days = Math.max(1, Math.round((c.getTime() - o.getTime()) / 864e5));
    const ilDay = (d: Date) => d.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
    const when = ilDay(c) === ilDay(new Date()) ? 'היום' : `ב-${ilDay(c)}`;
    const atTarget = t.target_price != null && Math.abs(exit - Number(t.target_price)) / exit < 0.005;
    const tail = `רוצים לדעת כשאני נכנסת לעסקה הבאה? 👇\nhttps://www.shirandimor.com/alerts?src=channel\n\n🔔 ותפעילו פעמון בערוץ, שלא תפספסו\n\nזו לא המלצה להשקעה`;
    if (pct < 0) return `${t.symbol} נסגרה ${when} בסטופ\n${pctTxt} אחרי ${days} ימים.\n\nלא כיף, אבל בשביל זה יש סטופ: את ההפסד הזה קבעתי מראש, עוד לפני שנכנסתי - ולא חיכיתי שהמניה "תחזור".\n\nעסקה שנסגרה לפי התוכנית היא עסקה טובה, גם כשהיא בהפסד. ממשיכים לעסקה הבאה.\n\n${tail}`;
    if (atTarget) return `${t.symbol} נסגרה ${when} ביעד 🎯\n${pctTxt} ב-${days} ימים.\n\nכשנכנסתי ב-${ilDay(o)} כבר ידעתי איפה אני יוצאת. ${when === 'היום' ? 'היום' : 'ב-' + ilDay(c)} המחיר הגיע לשם, הפקודה עשתה את שלה - ואני רק קיבלתי הודעה 🙂\n\nשואלים אותי הרבה מה הסוד. זה הסוד: להחליט מראש, ואז לא להפריע לעסקה לעבוד.\n\n${tail}`;
    return `${t.symbol} נסגרה ${when} ברווח\n${pctTxt} ב-${days} ימים.\n\nנכנסתי ב-${ilDay(o)}, ויצאתי לפי התוכנית - בלי לנסות לסחוט עוד כמה אחוזים.\n\nרווח שנלקח לפי התוכנית שווה יותר מרווח שהיה "יכול להיות".\n\n${tail}`;
  })();

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 24, padding: 20, marginBottom: 14 };
  const pre: React.CSSProperties = { whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 14.5, lineHeight: 1.7, background: ceo.surfaceRaised, borderRadius: 16, padding: 14, margin: '10px 0', maxHeight: 420, overflowY: 'auto' };
  const btn = (bg: string, color: string): React.CSSProperties => ({ background: bg, color, border: 'none', borderRadius: 999, padding: '10px 18px', fontWeight: 700, fontSize: 14.5, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  return (
    <CeoShell title="מה מפרסמים היום בערוץ">
      <div style={{ maxWidth: 760 }}>
        <div style={{ ...card, background: ceo.accentSoft, lineHeight: 1.8, fontSize: 14.5 }}>
          <b>בכל יום רק 2 דברים:</b> עדכון הבוקר ותמונה אחת. מעתיקים, מדביקים בערוץ ומסמנים ✓. כל השאר - רק כשקורה משהו (עסקה, לייב), בתפריט הסגור למטה.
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
          <div style={{ fontSize: 17, fontWeight: 800 }}>2. תמונת היום</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4, lineHeight: 1.7 }}>לכל תמונה: פוסט בערוץ (📎 בתוך הערוץ) וגם סטטוס אישי (לשונית "עדכונים" ← הסטטוס שלי) - לערוץ עצמו אין סטטוס. מדביקים את הכיתוב מתחת לתמונה (שם הלינק לחיץ).</div>
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {stories.filter((x) => x.key === pickKey).map((st) => ({ st, k: stories.indexOf(st) })).map(({ st, k }) => posted.includes(st.key) ? (
              <div key={st.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderRadius: 14, padding: '8px 12px', background: ceo.successBg, fontSize: 13.5, color: ceo.textSecondary }}>
                <span>✓ עלה היום: <b>{st.label}</b></span>
                <button onClick={() => togglePosted(st.key)} style={{ ...btn('transparent', ceo.textTertiary), padding: '4px 10px', fontSize: 12.5 }}>ביטול</button>
              </div>
            ) : (
              <div key={st.key} style={{ display: 'flex', gap: 14, border: `1px solid ${ceo.borderSoft}`, borderRadius: 20, padding: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 92, flexShrink: 0 }}>
                  {previews[st.key + ':' + themeOf(st, k)] ? <img src={previews[st.key + ':' + themeOf(st, k)]} alt="" style={{ width: 92, height: 164, objectFit: 'cover', borderRadius: 12, display: 'block' }} /> : <div style={{ width: 92, height: 164, borderRadius: 12, background: ceo.neutralBg }} />}
                  <button onClick={() => setThemeShift((t) => ({ ...t, [st.key]: (t[st.key] || 0) + 1 }))} style={{ ...btn('transparent', ceo.textSecondary), padding: '6px 0', fontSize: 12.5, width: '100%' }}>עיצוב אחר</button>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, color: ceo.accent, fontWeight: 700 }}>{st.label}</div>
                  <div style={{ fontSize: 15, fontWeight: 700, margin: '2px 0 8px' }}>{st.title}</div>
                  <div style={{ ...pre, margin: '0 0 8px', fontSize: 13.5 }}>{flat(st.caption)}</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => drawStory(st, k)} style={btn(ceo.accent, '#fff')}>הורדת תמונה</button>
                    <button onClick={() => copy(flat(st.caption))} style={btn('transparent', ceo.accent)}>העתקת כיתוב</button>
                    <button onClick={() => togglePosted(st.key)} style={btn('transparent', ceo.success)}>✓ העליתי</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <details style={{ ...card, padding: 0 }}>
          <summary style={{ padding: 16, fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>כשקורה משהו - עסקה חדשה, עסקה שנסגרה, לייב, פוסט נוסף ▾</summary>
          <div style={{ padding: '0 12px 12px' }}>
        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>פוסט הצהריים לערוץ · {series.theme}</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>סדרת &quot;איך מתחילים&quot; - כל יום נושא אחר: הפחדים, למי זה מתאים, איך קוראים עסקה. בלי סכומי רווח.</div>
          {posted.includes('post') ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, borderRadius: 14, padding: '8px 12px', background: ceo.successBg, fontSize: 13.5 }}>
              <span>✓ פורסם היום</span>
              <button onClick={() => togglePosted('post')} style={{ ...btn('transparent', ceo.textTertiary), padding: '4px 10px', fontSize: 12.5 }}>ביטול</button>
            </div>
          ) : (
            <>
              <div style={{ ...pre, marginTop: 10 }}>{`${series.post}\n\n${series.link}\n\n${BELL_LINE}`}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button onClick={() => copy(`${series.post}\n\n${series.link}\n\n${BELL_LINE}`)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
                <button onClick={() => togglePosted('post')} style={btn('transparent', ceo.success)}>✓ פרסמתי</button>
              </div>
            </>
          )}
          {isSunday && (
            <div style={{ marginTop: 14, borderTop: `1px solid ${ceo.borderSoft}`, paddingTop: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>ראשון: פוסט &quot;חדשים בערוץ?&quot;</div>
              <div style={{ fontSize: 13, color: ceo.textSecondary, margin: '4px 0 8px' }}>כל שבוע מצטרפים חדשים מההזמנות - שיבינו מי את ומה עושים כאן.</div>
              <div style={pre}>{`${WELCOME_POST}\n\n${BELL_LINE}`}</div>
              <button onClick={() => copy(`${WELCOME_POST}\n\n${BELL_LINE}`)} style={{ ...btn(ceo.accent, '#fff'), marginTop: 8 }}>📋 להעתיק</button>
            </div>
          )}
        </div>

        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>3. כשנכנסת לעסקה חדשה</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>רק כשבאמת נפתחה עסקה. בלי המניה - הפרטים למנויים.</div>
          <div style={pre}>{tradeLine}</div>
          <button onClick={() => copy(tradeLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
        </div>

        {openTrades.length > 0 && openUpdate && (
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>עדכון על עסקה פתוחה</div>
            <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>האחוז מחושב מהמחיר האחרון באתר. בתיק באתר שם המניה מוסתר ממי שאינו מנוי - כאן הוא מופיע, אלא אם מסמנים להסתיר.</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {openTrades.map((t) => (
                <button key={t.id} onClick={() => setPickT(t.id)} style={{ ...btn(pickT === t.id ? ceo.accent : 'transparent', pickT === t.id ? '#fff' : ceo.textPrimary), padding: '6px 12px', fontSize: 13.5, border: `1px solid ${ceo.border}` }}>{t.symbol}</button>
              ))}
            </div>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5, marginTop: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={hideSym} onChange={(e) => setHideSym(e.target.checked)} /> להסתיר את שם המניה
            </label>
            <div style={pre}>{openUpdate}</div>
            <button onClick={() => copy(openUpdate)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
          </div>
        )}

        {closedTrades.length > 0 && closedPost && (
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>עסקה שנסגרה</div>
            <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>מ-7 הימים האחרונים. פוסט אישי מוכן - גם על הפסד.</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {closedTrades.map((t) => (
                <button key={t.id} onClick={() => setPickC(t.id)} style={{ ...btn(pickC === t.id ? ceo.accent : 'transparent', pickC === t.id ? '#fff' : ceo.textPrimary), padding: '6px 12px', fontSize: 13.5, border: `1px solid ${ceo.border}` }}>{t.symbol}</button>
              ))}
            </div>
            <div style={pre}>{closedPost}</div>
            <button onClick={() => copy(closedPost)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
          </div>
        )}

        {liveLine && (
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800 }}>4. הלייב הקרוב</div>
            <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>יום-יומיים לפני, ושוב ביום עצמו.</div>
            <div style={pre}>{liveLine}</div>
            <button onClick={() => copy(liveLine)} style={btn(ceo.accent, '#fff')}>📋 להעתיק</button>
          </div>
        )}

        <a href="/admin/channel-invites" style={{ ...card, display: 'block', textDecoration: 'none', color: 'inherit', border: `2px solid ${ceo.accent}` }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>📨 הזמנות לערוץ - במנות של 30 ←</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>מי במנה הבאה, וכפתור &quot;שלחתי את המנה&quot; שמסמן גם במאנדיי</div>
        </a>

        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>כמה עוקבים יש בערוץ עכשיו?</div>
          <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 4 }}>רואים בראש הערוץ בווטסאפ. היעד: 100. מתעדכן בלוח.</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input inputMode="numeric" value={followers} onChange={(e) => setFollowers(e.target.value)} style={{ width: 110, padding: '10px 12px', borderRadius: 10, border: `1px solid ${ceo.border}`, fontFamily: 'inherit', fontSize: 15 }} />
            <button onClick={saveFollowers} style={btn(ceo.accent, '#fff')}>שמירה</button>
          </div>
        </div>
          </div>
        </details>
      </div>
      {toast && <div style={{ position: 'fixed', bottom: 24, insetInlineStart: '50%', transform: 'translateX(50%)', background: '#111', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 700, zIndex: 50 }}>{toast}</div>}
    </CeoShell>
  );
}
